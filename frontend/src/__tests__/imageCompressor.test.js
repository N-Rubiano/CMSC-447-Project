import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  compressFieldPhoto,
  buildCompressedPhotoFormData,
  getPhotoCompressionPreset,
  setPhotoCompressionPreset,
  _resetImageCompressorCache,
} from '../utils/imageCompressor';

describe('imageCompressor utility', () => {
  let origCreateImageBitmap;
  let origCreateElement;
  let canvasDraws;

  beforeEach(() => {
    _resetImageCompressorCache();
    setPhotoCompressionPreset('high');
    origCreateImageBitmap = globalThis.createImageBitmap;
    origCreateElement = document.createElement.bind(document);
    canvasDraws = [];
  });

  afterEach(() => {
    globalThis.createImageBitmap = origCreateImageBitmap;
    vi.restoreAllMocks();
    _resetImageCompressorCache();
  });

  function mockBitmapAndCanvas(srcWidth, srcHeight, { webpSupported = true } = {}) {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: srcWidth,
      height: srcHeight,
      close: vi.fn(),
    });

    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      const el = origCreateElement(tagName);
      if (tagName === 'canvas') {
        el.getContext = () => ({
          fillStyle: '#FFFFFF',
          fillRect: vi.fn(),
          drawImage: vi.fn(() => {
            canvasDraws.push({ width: el.width, height: el.height });
          }),
        });
        el.toBlob = (cb, mime) => {
          const outMime =
            mime === 'image/webp' && !webpSupported
              ? 'image/png'
              : mime;
          cb(new Blob([`mock-${el.width}x${el.height}`], { type: outMime }));
        };
      }
      return el;
    });
  }

  it('strictly bypasses architectural PDF files without altering bytes', async () => {
    const pdfFile = new File(['%PDF-1.7 blueprint vectors'], 'A-101-Plan.pdf', {
      type: 'application/pdf',
    });
    const res = await compressFieldPhoto(pdfFile);
    expect(res.skipped).toBe(true);
    expect(res.reason).toBe('pdf');
    expect(res.fullFile).toBe(pdfFile);
    expect(res.thumbnailFile).toBeNull();
  });

  it('compresses a 4000x3000 photo into 1920x1440 WebP full and 320x240 WebP thumbnail', async () => {
    mockBitmapAndCanvas(4000, 3000, { webpSupported: true });
    const rawFile = new File(['camera-raw-bytes'], 'IMG_1024.JPG', { type: 'image/jpeg' });

    const res = await compressFieldPhoto(rawFile);
    expect(res.skipped).toBe(false);
    expect(canvasDraws).toEqual([
      { width: 1920, height: 1440 },
      { width: 320, height: 240 },
    ]);
    expect(res.fullFile.type).toBe('image/webp');
    expect(res.fullFile.name).toBe('IMG_1024.webp');
    expect(res.thumbnailFile.type).toBe('image/webp');
    expect(res.thumbnailFile.name).toBe('IMG_1024-thumb.webp');
  });

  it('never upscales images smaller than 1920px while still building a 320px thumbnail', async () => {
    mockBitmapAndCanvas(800, 600, { webpSupported: true });
    const smallFile = new File(['small-bytes'], 'detail.png', { type: 'image/png' });

    const res = await compressFieldPhoto(smallFile);
    expect(res.skipped).toBe(false);
    expect(canvasDraws).toEqual([
      { width: 800, height: 600 },
      { width: 320, height: 240 },
    ]);
  });

  it('falls back to JPEG encoding when browser canvas does not support WebP encoding', async () => {
    mockBitmapAndCanvas(3000, 4000, { webpSupported: false });
    const portraitFile = new File(['portrait-bytes'], 'portrait.jpg', { type: 'image/jpeg' });

    const res = await compressFieldPhoto(portraitFile);
    expect(res.skipped).toBe(false);
    expect(canvasDraws).toEqual([
      { width: 1440, height: 1920 },
      { width: 240, height: 320 },
    ]);
    expect(res.fullFile.type).toBe('image/jpeg');
    expect(res.fullFile.name).toBe('portrait.jpg');
    expect(res.thumbnailFile.type).toBe('image/jpeg');
  });

  it('respects stored compact cellular preset and includes both tiers in FormData', async () => {
    mockBitmapAndCanvas(4000, 2000, { webpSupported: true });
    setPhotoCompressionPreset('compact');
    expect(getPhotoCompressionPreset()).toBe('compact');

    const rawFile = new File(['raw-bytes'], 'conduit.jpg', { type: 'image/jpeg' });
    const formData = await buildCompressedPhotoFormData(rawFile, {
      type: 'progress',
      caption: 'Conduit fastened',
    });

    expect(canvasDraws).toEqual([
      { width: 1280, height: 640 },
      { width: 320, height: 160 },
    ]);
    expect(formData.get('photo')).toBeInstanceOf(File);
    expect(formData.get('thumbnail')).toBeInstanceOf(File);
    expect(formData.get('type')).toBe('progress');
    expect(formData.get('caption')).toBe('Conduit fastened');
  });

  it('fails open when decoding is unsupported (e.g. HEIC on desktop Chromium)', async () => {
    globalThis.createImageBitmap = vi.fn().mockRejectedValue(new Error('Unsupported HEIC'));
    const heicFile = new File(['heic-bytes'], 'site.heic', { type: 'image/heic' });

    const res = await compressFieldPhoto(heicFile, { decodeTimeoutMs: 30 });
    expect(res.skipped).toBe(true);
    expect(res.fullFile).toBe(heicFile);
    expect(res.thumbnailFile).toBeNull();
  });
});
