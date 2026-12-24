/// <reference lib="webworker" />
import exifr from 'exifr';
import { dHash, sha256Hex } from '@/core/hash';

export interface Processed {
  sha256: string; phash: string; w: number; h: number;
  exif: Record<string, unknown> | null;
  thumb: Blob; preview: Blob | null; fhd: Blob | null; uhd: Blob | null;
}
const q = 0.86;
async function scale(bmp: ImageBitmap, max: number, quality = q): Promise<Blob> {
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); // không phóng to giả tạo
  const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)));
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/webp', quality });
}
self.onmessage = async (e: MessageEvent<{ id: number; file: Blob; source?: Blob; uhd: boolean }>) => {
  const { id, file, source, uhd } = e.data;
  try {
    const sha256 = await sha256Hex(await file.arrayBuffer());
    let exif: Record<string, unknown> | null = null;
    try {
      exif = (await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, reviveValues: false, translateValues: false, pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'OffsetTimeOriginal', 'OffsetTimeDigitized', 'OffsetTime', 'Make', 'Model', 'LensModel', 'Orientation', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'] })) ?? null;
    } catch { exif = null; }
    // 'from-image': trình duyệt tự xoay theo EXIF Orientation, nên ảnh chụp dọc luôn đúng chiều.
    const bmp = await createImageBitmap(source ?? file, { imageOrientation: 'from-image' });
    const big = Math.max(bmp.width, bmp.height);
    const thumb = await scale(bmp, 400, 0.8);
    const preview = big > 400 ? await scale(bmp, 1280) : null;
    const fhd = big > 1280 ? await scale(bmp, 1920) : null;
    const u = uhd && big > 1920 ? await scale(bmp, 3840, 0.88) : null;
    const c = new OffscreenCanvas(9, 8), x = c.getContext('2d', { willReadFrequently: true })!;
    x.imageSmoothingQuality = 'high';
    const small = await createImageBitmap(thumb);
    x.drawImage(small, 0, 0, 9, 8);
    const d = x.getImageData(0, 0, 9, 8).data;
    const gray = Array.from({ length: 72 }, (_, i) => d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114);
    const r: Processed = { sha256, phash: dHash(gray), w: bmp.width, h: bmp.height, exif, thumb, preview, fhd, uhd: u };
    bmp.close();
    self.postMessage({ id, ok: true, r });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
