"""
services/storage.py — Shared Supabase Storage helpers for blueprints and project documents.
"""
import json
import logging
import os
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional

from fastapi import HTTPException

from ..config import settings as cfg

logger = logging.getLogger(__name__)


def get_writable_uploads_dir(subdir: str = "") -> Path:
    """Return a writable uploads directory (avoiding read-only /var/task on Vercel)."""
    candidates: list[Path] = []
    if not os.getenv("VERCEL"):
        candidates.append(Path(__file__).parent.parent.parent / "uploads")
    candidates.append(Path(tempfile.gettempdir()) / "uploads")

    for base in candidates:
        target = base / subdir if subdir else base
        try:
            target.mkdir(parents=True, exist_ok=True)
            if os.access(target, os.W_OK):
                return target
        except Exception:
            continue

    fallback = Path("/tmp/uploads") / subdir if subdir else Path("/tmp/uploads")
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def persist_local_upload(content: bytes, filename: str, public_url: Optional[str] = None, subdir: str = "") -> Optional[str]:
    """Write uploaded bytes to writable local/tmp storage when needed. Return path string or None."""
    try:
        dest = get_writable_uploads_dir(subdir) / filename
        dest.write_bytes(content)
        return str(dest)
    except OSError as exc:
        if public_url:
            logger.warning("Local upload cache skipped for %s (%s); remote URL preserved.", filename, exc)
            return None
        raise HTTPException(500, f"Failed to persist uploaded file locally: {exc}")


def upload_to_supabase_storage(
    content: bytes,
    filename: str,
    content_type: str,
    bucket: str = "blueprints",
    label: str = "file",
) -> Optional[str]:
    """Upload bytes to a public Supabase Storage bucket; return public URL or None in local dev."""
    base_url = (cfg.SUPABASE_URL or "").strip().rstrip("/")
    service_key = (cfg.SUPABASE_SERVICE_ROLE_KEY or "").strip()
    is_vercel = bool(os.getenv("VERCEL"))
    if not base_url or not service_key:
        logger.warning("Supabase Storage skipped: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing")
        if is_vercel:
            raise HTTPException(
                500,
                f"{label.capitalize()} storage is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).",
            )
        return None

    obj_url = f"{base_url}/storage/v1/object/{bucket}/{filename}"
    headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
        "Content-Type": content_type or "application/octet-stream",
        "x-upsert": "true",
    }

    def _put() -> bool:
        req = urllib.request.Request(obj_url, data=content, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status in (200, 201)

    err_detail = "unexpected storage response"
    try:
        if _put():
            return f"{base_url}/storage/v1/object/public/{bucket}/{filename}"
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300]
        err_detail = f"HTTP {exc.code}: {body}"
        logger.error("Supabase Storage upload failed for %s: %s", filename, err_detail)
        if exc.code in (400, 404):
            try:
                bucket_req = urllib.request.Request(
                    f"{base_url}/storage/v1/bucket",
                    data=json.dumps({"id": bucket, "name": bucket, "public": True}).encode("utf-8"),
                    headers={
                        "Authorization": f"Bearer {service_key}",
                        "apikey": service_key,
                        "Content-Type": "application/json",
                    },
                    method="POST",
                )
                urllib.request.urlopen(bucket_req, timeout=10).read()
                if _put():
                    return f"{base_url}/storage/v1/object/public/{bucket}/{filename}"
            except urllib.error.HTTPError as retry_exc:
                retry_body = retry_exc.read().decode("utf-8", errors="replace")[:300]
                err_detail = f"HTTP {retry_exc.code}: {retry_body}"
                logger.error("Supabase Storage bucket create/retry failed for %s: %s", filename, err_detail)
            except Exception as retry_exc:
                err_detail = str(retry_exc)
                logger.error("Supabase Storage bucket create/retry failed for %s: %s", filename, err_detail)
    except Exception as exc:
        err_detail = str(exc)
        logger.error("Supabase Storage upload error for %s: %s", filename, err_detail)

    if is_vercel:
        raise HTTPException(502, f"Failed to persist {label} to Supabase Storage ({err_detail}).")
    return None


def delete_from_supabase_storage(public_url: Optional[str], default_bucket: str = "documents") -> None:
    """Best-effort delete of a Supabase Storage public object URL."""
    if not public_url or not isinstance(public_url, str) or not public_url.startswith(("http://", "https://")):
        return
    base_url = (cfg.SUPABASE_URL or "").strip().rstrip("/")
    service_key = (cfg.SUPABASE_SERVICE_ROLE_KEY or "").strip()
    if not base_url or not service_key:
        return

    marker = "/storage/v1/object/public/"
    if marker not in public_url:
        return
    tail = public_url.split(marker, 1)[1].split("?", 1)[0].lstrip("/")
    if "/" not in tail:
        return
    bucket, obj_path = tail.split("/", 1)
    bucket = bucket or default_bucket
    del_url = f"{base_url}/storage/v1/object/{bucket}/{obj_path}"
    req = urllib.request.Request(
        del_url,
        headers={"Authorization": f"Bearer {service_key}", "apikey": service_key},
        method="DELETE",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            pass
    except Exception as exc:
        logger.warning("Failed to delete remote storage object %s: %s", obj_path, exc)
