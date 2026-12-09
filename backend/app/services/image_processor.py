"""
services/image_processor.py — Server-side Pillow image safety net & thumbnail generator.

Ensures:
  1. Direct API / curl uploads or un-recompressed camera photos are EXIF-transposed
     and normalized to WebP (`max_edge=1920`, `quality=82`) with JPEG fallback.
  2. Every uploaded field photo receives a lightweight grid thumbnail (`max_edge=320`,
     `quality=75`)—reusing a valid client-generated thumbnail if supplied, or deriving
     one server-side automatically.
  3. PDFs and architectural blueprints bypass compression untouched.
  4. Synthetic test streams or unsupported codecs (e.g., HEIC without libheif) fail
     open safely rather than rejecting valid field uploads.
"""
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps, UnidentifiedImageError

FULL_MAX_EDGE = 1920
FULL_QUALITY = 82
THUMB_MAX_EDGE = 320
THUMB_QUALITY = 75

# Skip lossy re-encoding if client already produced an acceptably sized WebP <= 1920px
CLIENT_ALREADY_COMPRESSED_BYTES = 600 * 1024


@dataclass
class ProcessedPhotoAssets:
    full_bytes: bytes
    full_ext: str
    full_content_type: str
    thumb_bytes: Optional[bytes]
    thumb_ext: str
    thumb_content_type: str
    was_recompressed: bool = False


def _save_image_encoded(img: Image.Image, *, quality: int) -> tuple[bytes, str, str]:
    """Encode an EXIF-corrected Pillow Image as WebP, falling back to JPEG if needed."""
    rgb_or_rgba = img
    if img.mode in ("RGBA", "LA", "P"):
        if "transparency" in img.info or img.mode in ("RGBA", "LA"):
            rgb_or_rgba = img.convert("RGBA")
        else:
            rgb_or_rgba = img.convert("RGB")
    elif img.mode != "RGB":
        rgb_or_rgba = img.convert("RGB")

    buf = BytesIO()
    try:
        rgb_or_rgba.save(buf, format="WEBP", quality=quality, method=4)
        return buf.getvalue(), ".webp", "image/webp"
    except Exception:
        buf = BytesIO()
        if rgb_or_rgba.mode == "RGBA":
            bg = Image.new("RGB", rgb_or_rgba.size, (255, 255, 255))
            bg.paste(rgb_or_rgba, mask=rgb_or_rgba.split()[3])
            jpeg_img = bg
        else:
            jpeg_img = rgb_or_rgba.convert("RGB")
        jpeg_img.save(buf, format="JPEG", quality=min(95, quality + 2), optimize=True)
        return buf.getvalue(), ".jpg", "image/jpeg"


def _is_valid_client_thumbnail(thumb_bytes: bytes) -> Optional[tuple[bytes, str, str]]:
    """Verify client-provided thumbnail decodes cleanly and fits <= 400px longest edge."""
    try:
        with Image.open(BytesIO(thumb_bytes)) as t_img:
            fmt = (t_img.format or "").upper()
            w, h = t_img.size
            if w <= 0 or h <= 0 or max(w, h) > 400:
                return None
            if fmt == "WEBP":
                return thumb_bytes, ".webp", "image/webp"
            if fmt in ("JPEG", "JPG"):
                return thumb_bytes, ".jpg", "image/jpeg"
    except Exception:
        return None
    return None


def process_field_photo(
    raw_bytes: bytes,
    *,
    filename: str = "photo.jpg",
    content_type: Optional[str] = "image/jpeg",
    client_thumb_bytes: Optional[bytes] = None,
) -> ProcessedPhotoAssets:
    """
    Validate, EXIF-orient, compress (if uncompressed/oversized), and build a 320px thumbnail.
    PDFs and non-decodable streams pass through untouched without failing the request.
    """
    ext = (Path(filename).suffix or ".jpg").lower()
    ct = (content_type or "image/jpeg").strip().lower()

    if ext == ".pdf" or ct == "application/pdf":
        return ProcessedPhotoAssets(
            full_bytes=raw_bytes,
            full_ext=".pdf",
            full_content_type="application/pdf",
            thumb_bytes=None,
            thumb_ext="",
            thumb_content_type="",
            was_recompressed=False,
        )

    try:
        opened = Image.open(BytesIO(raw_bytes))
        orig_format = (opened.format or "").upper()
        oriented = ImageOps.exif_transpose(opened)
        oriented.load()
    except (UnidentifiedImageError, OSError, ValueError):
        return ProcessedPhotoAssets(
            full_bytes=raw_bytes,
            full_ext=ext or ".jpg",
            full_content_type=ct or "application/octet-stream",
            thumb_bytes=None,
            thumb_ext="",
            thumb_content_type="",
            was_recompressed=False,
        )

    width, height = oriented.size
    longest = max(width, height)

    # Keep client-side already compressed WebP intact to prevent double generation loss
    already_client_webp = (
        orig_format == "WEBP"
        and longest <= FULL_MAX_EDGE
        and len(raw_bytes) <= CLIENT_ALREADY_COMPRESSED_BYTES
    )
    if already_client_webp:
        full_bytes = raw_bytes
        full_ext = ".webp"
        full_ct = "image/webp"
        was_recompressed = False
    else:
        working = oriented.copy()
        if longest > FULL_MAX_EDGE:
            working.thumbnail((FULL_MAX_EDGE, FULL_MAX_EDGE), Image.Resampling.LANCZOS)
        full_bytes, full_ext, full_ct = _save_image_encoded(working, quality=FULL_QUALITY)
        was_recompressed = True

    # Reuse validated client thumbnail or generate a 320px WebP thumbnail server-side
    reused = _is_valid_client_thumbnail(client_thumb_bytes) if client_thumb_bytes else None
    if reused is not None:
        thumb_bytes, thumb_ext, thumb_ct = reused
    else:
        thumb_img = oriented.copy()
        if longest > THUMB_MAX_EDGE:
            thumb_img.thumbnail((THUMB_MAX_EDGE, THUMB_MAX_EDGE), Image.Resampling.LANCZOS)
        thumb_bytes, thumb_ext, thumb_ct = _save_image_encoded(thumb_img, quality=THUMB_QUALITY)

    return ProcessedPhotoAssets(
        full_bytes=full_bytes,
        full_ext=full_ext,
        full_content_type=full_ct,
        thumb_bytes=thumb_bytes,
        thumb_ext=thumb_ext,
        thumb_content_type=thumb_ct,
        was_recompressed=was_recompressed,
    )
