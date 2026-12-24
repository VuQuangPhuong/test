import type { DateSource } from './types';

export interface TakenResult { takenAt: string; source: DateSource; guessed: boolean; tzOffset: number | null }

const pad = (n: number, l = 2) => String(n).padStart(l, '0');

/** Kiểm tra ngày có thật trên lịch (loại 31/02, tháng 13…). */
export function validYmd(y: number, m: number, d: number, maxYear = new Date().getFullYear() + 1): boolean {
  if (y < 1900 || y > maxYear || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const build = (y: number, m: number, d: number, h = 12, mi = 0, s = 0) =>
  `${pad(y, 4)}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;

/** Đọc chuỗi EXIF "YYYY:MM:DD HH:mm:ss" đúng như giờ địa phương nơi chụp. */
export function parseExifDate(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  if (!validYmd(y!, mo!, d!) || h! > 23 || mi! > 59 || s! > 59) return null;
  return build(y!, mo!, d!, h!, mi!, s!);
}

/** "+07:00" → 420 */
export function parseOffset(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^([+-])(\d{2}):?(\d{2})$/);
  if (!m) return null;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** Tên file: IMG_20240131_182233, 2024-01-31 18.22.33, Screenshot…, WhatsApp, 31-01-2024, zalo epoch ms… */
export function dateFromText(name: string): { date: string; hasTime: boolean } | null {
  const s = name.replace(/\.[a-z0-9]{2,5}$/i, '');
  let m = s.match(/(?<!\d)((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?:[-_ .T]*(?:at |lúc )?(\d{2})[-_.:hH]?(\d{2})(?:[-_.:mM]?(\d{2}))?(?:\d{3})?)?(?!\d)/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (validYmd(y, mo, d)) {
      const h = Number(m[4]), mi = Number(m[5]), sec = Number(m[6] ?? 0);
      const ok = m[4] !== undefined && h < 24 && mi < 60 && sec < 60;
      return { date: ok ? build(y, mo, d, h, mi, sec) : build(y, mo, d), hasTime: ok };
    }
  }
  m = s.match(/(?<!\d)(\d{1,2})[-_. ](\d{1,2})[-_. ]((?:19|20)\d{2})(?!\d)/); // kiểu Việt Nam: ngày-tháng-năm
  if (m && validYmd(Number(m[3]), Number(m[2]), Number(m[1]))) {
    return { date: build(Number(m[3]), Number(m[2]), Number(m[1])), hasTime: false };
  }
  m = s.match(/(?<!\d)(1[0-9]{12})(?!\d)/); // epoch mili-giây (Zalo, Facebook)
  if (m) {
    const t = epochToLocal(Number(m[1]), 420);
    if (validYmd(Number(t.slice(0, 4)), Number(t.slice(5, 7)), Number(t.slice(8, 10)))) return { date: t, hasTime: true };
  }
  return null;
}

/** Thư mục gần ảnh nhất được ưu tiên. Chấp nhận "2024", "2024-05", "Tháng 5-2024", "20240531 Đà Lạt". */
export function dateFromFolder(path: string): string | null {
  const parts = path.split(/[\\/]/).filter(Boolean).reverse();
  for (const p of parts) {
    const full = dateFromText(p + '.x');
    if (full) return full.date;
    let m = p.match(/(?<!\d)((?:19|20)\d{2})[-_. ](\d{1,2})(?!\d)/);
    if (m && validYmd(Number(m[1]), Number(m[2]), 1)) return build(Number(m[1]), Number(m[2]), 1);
    m = p.match(/(?:tháng|thang|t)?\s*(?<!\d)(\d{1,2})[-_. ]+(?:năm |nam )?((?:19|20)\d{2})(?!\d)/i);
    if (m && validYmd(Number(m[2]), Number(m[1]), 1)) return build(Number(m[2]), Number(m[1]), 1);
  }
  for (const p of parts) {
    const m = p.match(/(?<!\d)((?:19|20)\d{2})(?!\d)/);
    if (m && validYmd(Number(m[1]), 1, 1)) return build(Number(m[1]), 1, 1);
  }
  return null;
}

export function epochToLocal(ms: number, offsetMin = 420): string {
  return new Date(ms + offsetMin * 60000).toISOString().slice(0, 19);
}

export interface ExifDates {
  DateTimeOriginal?: unknown; CreateDate?: unknown; ModifyDate?: unknown;
  OffsetTimeOriginal?: unknown; OffsetTimeDigitized?: unknown; OffsetTime?: unknown;
}

/**
 * Xác định thời gian chụp theo thứ tự ưu tiên 1→6.
 * Ngày tải lên KHÔNG BAO GIỜ được dùng làm ngày chụp.
 */
export function resolveTaken(input: { exif?: ExifDates | null; metadataDate?: string | null; fileName: string; folderPath?: string; mtime?: number | null }): TakenResult {
  const off = parseOffset(input.exif?.OffsetTimeOriginal) ?? parseOffset(input.exif?.OffsetTimeDigitized) ?? parseOffset(input.exif?.OffsetTime);
  const orig = parseExifDate(input.exif?.DateTimeOriginal);
  if (orig) return { takenAt: orig, source: 'exif', guessed: false, tzOffset: off };
  const created = parseExifDate(input.exif?.CreateDate) ?? input.metadataDate ?? null;
  if (created) return { takenAt: created, source: 'metadata', guessed: false, tzOffset: off };
  const fn = dateFromText(input.fileName);
  if (fn) return { takenAt: fn.date, source: 'filename', guessed: true, tzOffset: null };
  const fd = input.folderPath ? dateFromFolder(input.folderPath) : null;
  if (fd) return { takenAt: fd, source: 'folder', guessed: true, tzOffset: null };
  if (input.mtime) return { takenAt: epochToLocal(input.mtime), source: 'mtime', guessed: true, tzOffset: null };
  return { takenAt: '', source: 'unknown', guessed: true, tzOffset: null };
}

export const SOURCE_LABEL: Record<DateSource, string> = {
  exif: 'Ngày chụp gốc trong ảnh', metadata: 'Ngày tạo trong ảnh', filename: 'Đoán từ tên file',
  folder: 'Đoán từ tên thư mục', mtime: 'Đoán từ ngày sửa file', manual: 'Gia đình nhập', unknown: 'Chưa rõ ngày',
};

/* ---------- Định dạng tiếng Việt ---------- */
const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const ymd = (s?: string) => (s ?? '').slice(0, 10);
export function todayYmd(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
export function fmtDate(s?: string, style: 'short' | 'long' | 'full' | 'month' = 'short'): string {
  const v = ymd(s);
  if (!v) return 'Chưa rõ ngày';
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  if (style === 'month') return `Tháng ${m}, ${y}`;
  if (style === 'short') return `${pad(d)}.${pad(m)}.${y}`;
  const long = `${d} tháng ${m}, ${y}`;
  return style === 'long' ? long : `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${long}`;
}
export function fmtRange(a?: string, b?: string): string {
  if (!a && !b) return '';
  if (!b || ymd(a) === ymd(b)) return fmtDate(a || b);
  if (!a) return fmtDate(b);
  return `${fmtDate(a)} – ${fmtDate(b)}`;
}
export function addDays(date: string, n: number): string {
  const [y, m, d] = ymd(date).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const minutesBetween = (a: string, b: string) => (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 60000;
