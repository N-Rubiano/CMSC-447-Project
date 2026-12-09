r"""
migrations/backfill_photo_thumbnails.py — Idempotent backfill for legacy `pin_photos` rows.

What it does:
  1. Converts existing HTTP(S) `pin_photos` rows missing `thumbnail_url` (or pointing
     to uncompressed/non-WebP originals) into two-tier WebP assets via `process_field_photo`,
     uploading them under fresh unique filenames with `Cache-Control: public, max-age=31536000, immutable`
     and updating `pin_photos.url` + `pin_photos.thumbnail_url` (deleting superseded objects
     only after DB persistence succeeds).
  2. Optionally removes orphaned relative `/uploads/...` rows on Postgres when `--prune-missing`
     is supplied and no matching local file exists on disk.

Usage:
  cd backend
  .\venv\Scripts\python.exe -m migrations.backfill_photo_thumbnails --prune-missing
"""
from __future__ import annotations

import argparse
import os
import sys
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.database import execute_query, execute_write, settings  # noqa: E402
from app.services.image_processor import process_field_photo  # noqa: E402
from app.services.storage import (  # noqa: E402
    delete_file_from_storage,
    get_writable_uploads_dir,
    persist_local_upload,
    upload_file_to_storage,
)


def _needs_backfill(row: dict) -> bool:
    url = str(row.get("url") or "").strip()
    thumb = str(row.get("thumbnail_url") or "").strip()
    if not url.startswith(("http://", "https://")):
        return False
    if not thumb or thumb == url or "/thumbs/" not in thumb:
        return True
    return False


def backfill_pin_photos(*, prune_missing: bool = False, dry_run: bool = False) -> dict:
    """Process legacy `pin_photos` rows and return summary counts."""
    rows = execute_query(
        "SELECT id, pin_id, url, thumbnail_url, created_at FROM pin_photos ORDER BY created_at DESC"
    )
    stats = {
        "total": len(rows),
        "updated": 0,
        "pruned_orphans": 0,
        "skipped": 0,
        "errors": [],
    }
    uploads_dir = get_writable_uploads_dir()

    for row in rows:
        row_id = row["id"]
        url = str(row.get("url") or "").strip()

        if url.startswith("/uploads/"):
            rel = url[len("/uploads/") :].lstrip("/")
            local_exists = (uploads_dir / rel).is_file()
            if not local_exists and prune_missing:
                if not dry_run:
                    execute_write("DELETE FROM pin_photos WHERE id=:id", {"id": row_id})
                stats["pruned_orphans"] += 1
                print(f"[PRUNE] Removed dead ephemeral photo row {row_id}: {url}")
            else:
                stats["skipped"] += 1
            continue

        if not _needs_backfill(row):
            stats["skipped"] += 1
            continue

        try:
            req = urllib.request.Request(url, method="GET")
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw_bytes = resp.read()
                content_type = resp.headers.get("Content-Type", "image/jpeg")

            filename_hint = Path(url.split("?", 1)[0]).name or "legacy-photo.jpg"
            assets = process_field_photo(
                raw_bytes,
                filename=filename_hint,
                content_type=content_type,
            )

            stamp = int(datetime.now().timestamp() * 1000)
            token = uuid.uuid4().hex
            full_key = f"{stamp}-{token}{assets.full_ext}"
            thumb_key = f"thumbs/{stamp}-{token}{assets.thumb_ext}" if assets.thumb_bytes else None

            if dry_run:
                print(
                    f"[DRY-RUN] Would optimize {row_id}: {len(raw_bytes)}B -> "
                    f"full={len(assets.full_bytes)}B ({assets.full_ext}), "
                    f"thumb={len(assets.thumb_bytes or b'')}B ({assets.thumb_ext})"
                )
                stats["updated"] += 1
                continue

            new_full_url = upload_file_to_storage(
                assets.full_bytes,
                full_key,
                assets.full_content_type or "image/webp",
                bucket="pin-photos",
                label="photo",
                cache_control="public, max-age=31536000, immutable",
            )
            persist_local_upload(assets.full_bytes, full_key, public_url=new_full_url)
            final_full_url = new_full_url or f"/uploads/{full_key}"

            final_thumb_url = final_full_url
            if assets.thumb_bytes and thumb_key:
                new_thumb_url = upload_file_to_storage(
                    assets.thumb_bytes,
                    thumb_key,
                    assets.thumb_content_type or "image/webp",
                    bucket="pin-photos",
                    label="photo thumbnail",
                    cache_control="public, max-age=31536000, immutable",
                )
                persist_local_upload(assets.thumb_bytes, thumb_key, public_url=new_thumb_url)
                final_thumb_url = new_thumb_url or f"/uploads/{thumb_key}"

            execute_write(
                "UPDATE pin_photos SET url=:url, thumbnail_url=:thumb WHERE id=:id",
                {"url": final_full_url, "thumb": final_thumb_url, "id": row_id},
            )

            # Remove superseded un-cached / uncompressed remote asset
            old_thumb = str(row.get("thumbnail_url") or "").strip()
            if url and url != final_full_url:
                delete_file_from_storage(url, default_bucket="pin-photos")
            if old_thumb and old_thumb not in (url, final_thumb_url, final_full_url):
                delete_file_from_storage(old_thumb, default_bucket="pin-photos")

            stats["updated"] += 1
            print(
                f"[BACKFILLED] {row_id}: orig={len(raw_bytes)}B -> "
                f"full={len(assets.full_bytes)}B, thumb={len(assets.thumb_bytes or b'')}B"
            )
        except Exception as exc:
            stats["errors"].append({"id": row_id, "error": str(exc)})
            print(f"[ERROR] {row_id}: {exc}", file=sys.stderr)

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Backfill missing WebP thumbnails and prune dead local paths in pin_photos.")
    parser.add_argument("--prune-missing", action="store_true", help="Delete orphaned /uploads/... rows missing on disk.")
    parser.add_argument("--dry-run", action="store_true", help="Inspect candidates without modifying storage or DB.")
    args = parser.parse_args()

    if not settings.use_postgres and os.getenv("ALLOW_SQLITE_BACKFILL", "").lower() != "true":
        print("Notice: running against SQLite.", file=sys.stderr)

    result = backfill_pin_photos(prune_missing=args.prune_missing, dry_run=args.dry_run)
    print("Backfill summary:", result)
    return 1 if result["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
