/**
 * Client-side two-tier image compression utility for PunchList Pro field photos.
 *
 * Produces:
 *   1. `fullFile`      — Longest edge capped at 1920px (or 1280px in compact preset), EXIF-oriented,
 *                        WebP (quality 0.82) with automatic JPEG fallback (~250–350 KB).
 *   2. `thumbnailFile` — Longest edge capped at 320px, WebP (quality 0.75) (~25–40 KB) for fast
 *                        grid rendering on cellular/tablet screens.
 *
 * Strictly bypasses PDFs / blueprints so architectural sheets preserve full vector clarity.
 */

export const PHOTO_COMPRESSION_STORAGE_KEY = 'punchlist_photo_compression';

export const PHOTO_COMPRESSION_PRESETS = {
  high: {
    id: 'high',
    label: 'High Clarity (1920px WebP · ~300 KB)',
    fullMaxEdge: 1920,
    fullQuality: 0.82,
    thumbMaxEdge: 320,
    thumbQuality: 0.75,
  },
  compact: {
    id: 'compact',
    label: 'Field Cellular (1280px WebP · ~160 KB)',
    fullMaxEdge: 1280,
    fullQuality: 0.72,
    thumbMaxEdge: 320,
    thumbQuality: 0.68,
  },
};

export function getPhotoCompressionPreset() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PHOTO_COMPRESSION_STORAGE_KEY) : null;
    if (raw && PHOTO_COMPRESSION_PRESETS[raw]) return raw;
  } catch {
    // Ignore storage unavailability
  }
  return 'high';
}

export function setPhotoCompressionPreset(preset) {
  const normalized = PHOTO_COMPRESSION_PRESETS[preset] ? preset : 'high';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PHOTO_COMPRESSION_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage unavailability
  }
  return normalized;
}

export function isPdfFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return mime === 'application/pdf' || mime.endsWith('/pdf') || name.endsWith('.pdf');
}

function isCompressibleRasterFile(file) {
  if (!file) return false;
  if (isPdfFile(file)) return false;
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  if (mime === 'image/svg+xml' || name.endsWith('.svg')) return false;
  if (mime.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|heic|heif|bmp|tiff?)$/i.test(name);
}

function stripExtension(filename = 'photo') {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

let _cachedOutputFormat = null;

async function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob || null), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function detectOutputFormat() {
  if (_cachedOutputFormat) return _cachedOutputFormat;
  if (typeof document !== 'undefined') {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const ctx = typeof probe.getContext === 'function' ? probe.getContext('2d') : null;
    if (ctx) {
      const webpBlob = await canvasToBlob(probe, 'image/webp', 0.8);
      if (webpBlob && webpBlob.type === 'image/webp') {
        _cachedOutputFormat = { mime: 'image/webp', ext: 'webp' };
        return _cachedOutputFormat;
      }
    }
  }
  _cachedOutputFormat = { mime: 'image/jpeg', ext: 'jpg' };
  return _cachedOutputFormat;
}

async function decodeImageSource(file, { decodeTimeoutMs = 3000 } = {}) {
  // Prefer createImageBitmap with explicit EXIF orientation handling when available
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => {
            if (typeof bitmap.close === 'function') bitmap.close();
          },
        };
      }
    } catch {
      // Fall through to HTMLImageElement loader
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Image decode timed out'));
      }, decodeTimeoutMs);

      el.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Image decode failed'));
      };
      el.src = objectUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
    return {
      source: img,
      width,
      height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
}

async function renderTierFile({
  source,
  width,
  height,
  maxEdge,
  quality,
  mime,
  ext,
  outputName,
  lastModified,
}) {
  if (typeof document === 'undefined') return null;
  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return null;

  // White matte prevents transparent PNG alpha channels turning black under JPEG fallback
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  let blob = await canvasToBlob(canvas, mime, quality);
  let actualMime = mime;
  let actualExt = ext;
  if (!blob && mime !== 'image/jpeg') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    actualMime = 'image/jpeg';
    actualExt = 'jpg';
  }
  if (!blob) return null;

  const finalName = `${outputName}.${actualExt}`;
  if (typeof File !== 'undefined') {
    return new File([blob], finalName, {
      type: blob.type || actualMime,
      lastModified: lastModified || Date.now(),
    });
  }
  return blob;
}

/**
 * Compress a raster field photo into two tiers (`fullFile` & `thumbnailFile`).
 * Fails open to the original file if PDF or decoding isn't available in the runtime.
 */
export async function compressFieldPhoto(file, options = {}) {
  if (!file) {
    return { fullFile: file, thumbnailFile: null, skipped: true, reason: 'missing' };
  }
  if (isPdfFile(file)) {
    return { fullFile: file, thumbnailFile: null, skipped: true, reason: 'pdf' };
  }
  if (!isCompressibleRasterFile(file)) {
    return { fullFile: file, thumbnailFile: null, skipped: true, reason: 'unsupported' };
  }

  const presetKey = options.preset || getPhotoCompressionPreset();
  const preset = PHOTO_COMPRESSION_PRESETS[presetKey] || PHOTO_COMPRESSION_PRESETS.high;
  const fullMaxEdge = options.fullMaxEdge ?? preset.fullMaxEdge;
  const fullQuality = options.fullQuality ?? preset.fullQuality;
  const thumbMaxEdge = options.thumbMaxEdge ?? preset.thumbMaxEdge;
  const thumbQuality = options.thumbQuality ?? preset.thumbQuality;

  const decoded = await decodeImageSource(file, { decodeTimeoutMs: options.decodeTimeoutMs });
  if (!decoded) {
    return { fullFile: file, thumbnailFile: null, skipped: true, reason: 'decode_unavailable' };
  }

  try {
    const format = options.format || (await detectOutputFormat());
    const baseName = stripExtension(file.name || 'field-photo');
    const lastModified = file.lastModified || Date.now();

    const [fullFile, thumbnailFile] = await Promise.all([
      renderTierFile({
        source: decoded.source,
        width: decoded.width,
        height: decoded.height,
        maxEdge: fullMaxEdge,
        quality: fullQuality,
        mime: format.mime,
        ext: format.ext,
        outputName: baseName,
        lastModified,
      }),
      renderTierFile({
        source: decoded.source,
        width: decoded.width,
        height: decoded.height,
        maxEdge: thumbMaxEdge,
        quality: thumbQuality,
        mime: format.mime,
        ext: format.ext,
        outputName: `${baseName}-thumb`,
        lastModified,
      }),
    ]);

    if (!fullFile) {
      return { fullFile: file, thumbnailFile: null, skipped: true, reason: 'encode_failed' };
    }

    return {
      fullFile,
      thumbnailFile,
      skipped: false,
      originalSize: file.size || 0,
      compressedSize: fullFile.size || 0,
      thumbnailSize: thumbnailFile?.size || 0,
      width: decoded.width,
      height: decoded.height,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Helper to build FormData for `/api/pins/{pinId}/photos` with automatic two-tier compression.
 */
export async function buildCompressedPhotoFormData(file, fields = {}, options = {}) {
  const { fullFile, thumbnailFile } = await compressFieldPhoto(file, options);
  const formData = new FormData();
  formData.append('photo', fullFile || file);
  if (thumbnailFile) {
    formData.append('thumbnail', thumbnailFile);
  }
  for (const [key, val] of Object.entries(fields || {})) {
    if (val !== undefined && val !== null) {
      formData.append(key, String(val));
    }
  }
  return formData;
}

/** Reset cached format detection (for unit tests). */
export function _resetImageCompressorCache() {
  _cachedOutputFormat = null;
}
