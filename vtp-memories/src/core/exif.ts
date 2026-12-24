import exifr from 'exifr';

const PICK = ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'OffsetTimeOriginal', 'OffsetTimeDigitized', 'OffsetTime', 'Make', 'Model', 'LensModel', 'Orientation'];
const GPS = ['GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'];

/** Tìm khối "Exif\0\0" + tiêu đề TIFF. Cần cho HEIC, nơi cấu trúc hộp khác nhau giữa các hãng. */
export function findTiff(b: Uint8Array): Uint8Array | null {
  const end = b.length - 14;
  for (let i = 0; i < end; i++) {
    if (b[i] !== 0x45 || b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] !== 0 || b[i + 5] !== 0) continue;
    const t = i + 6, le = b[t] === 0x49 && b[t + 1] === 0x49 && b[t + 2] === 0x2a && b[t + 3] === 0, be = b[t] === 0x4d && b[t + 1] === 0x4d && b[t + 2] === 0 && b[t + 3] === 0x2a;
    if (le || be) return b.slice(t, Math.min(b.length, t + 262144));
  }
  return null;
}
/** Đọc EXIF của mọi định dạng; ngày giữ nguyên dạng chuỗi giờ địa phương nơi chụp. */
export async function readExif(b: Uint8Array): Promise<Record<string, unknown> | null> {
  const o = { tiff: true, exif: true, gps: true, xmp: false, reviveValues: false, translateValues: false, pick: [...PICK, ...GPS] };
  const get = async (x: Uint8Array) => { try { return ((await exifr.parse(x, o)) as Record<string, unknown> | undefined) ?? null; } catch { return null; } };
  const a = await get(b);
  if (a?.DateTimeOriginal || a?.CreateDate) return a;
  const t = findTiff(b), c = t ? await get(t) : null;
  if (c) delete c.errors;
  return c ?? a;
}
