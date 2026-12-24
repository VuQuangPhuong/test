/** Suy ra tên album từ đường dẫn thư mục. Chỉ làm gọn chữ có sẵn, không đặt thêm nội dung. */
const GENERIC = /^(dcim|camera|images?|pictures?|photos?|hinh|hinh anh|anh|new folder|untitled|\d{3}[a-z_]{3,8}|chon|goc|raw|export|screenshots?|download|\d+)$/;
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

export function tidyName(raw: string): string {
  // "02_GIA-DINH" hay "03 - Tết" là số thứ tự; "30 ngày tuổi" thì giữ nguyên.
  let s = raw.replace(/^\d{1,2}(?:\s*[-.]\s*|_+)(?=\p{L})/u, '');
  if (!/\s/.test(s) && s === s.toLocaleUpperCase('vi')) s = s.replace(/(?<=\p{L})-(?=\p{L})/gu, ' ');
  s = s.replace(/_+/g, ' ').trim();
  const day = s.match(/^((?:19|20)\d{2})[-. ]?(\d{2})[-. ]?(\d{2})$/);
  if (day) return `Ngày ${day[3]}.${day[2]}.${day[1]}`;
  // Bỏ số thứ tự "03 - " và ngày ở đầu, vì ngày đã có trong ảnh.
  const cut = s.replace(/^(?:19|20)\d{2}[-. ]?\d{2}(?:[-. ]?\d{2})?[-. ]+(?=\p{L})/u, '');
  if (cut.trim()) s = cut.trim();
  // Tên viết HOA toàn bộ thì đổi về dạng dễ đọc.
  if (s.length > 3 && s === s.toLocaleUpperCase('vi') && /\p{L}/u.test(s)) s = s.toLocaleLowerCase('vi').replace(/(^|\s)\p{L}/gu, (c) => c.toLocaleUpperCase('vi'));
  return s.replace(/\s+/g, ' ').slice(0, 90);
}
/** Thư mục chứa ảnh có tên chung chung (Camera, 100HONOR, Hinh anh…) thì lấy tên thư mục cha. */
export function albumFolder(parts: string[]): string[] {
  let n = parts.length;
  while (n > 1 && GENERIC.test(plain(parts[n - 1]!))) n--;
  return parts.slice(0, n);
}
export const TRAVEL = /(du lich|chuyen di|bien|da lat|nha trang|phu quoc|da nang|hoi an|sa pa|ha long|vung tau|quy nhon|hue|ha giang|travel|trip)/;
export function tagsFor(title: string): string[] {
  const t = plain(title), out: string[] = [];
  if (TRAVEL.test(t)) out.push('du lịch');
  if (/(ben noi|ben ngoai|dai gia dinh|ong ba)/.test(t)) out.push('đại gia đình');
  if (/\b(tet|noel|giang sinh|trung thu)\b/.test(t)) out.push('lễ tết');
  return out;
}
/** Gắn hồ sơ con khi tên thư mục chứa đúng tên con do gia đình đã nhập. */
export const childFor = <T extends { name: string; nickname?: string | null }>(title: string, kids: T[]): T | undefined => { const t = ` ${plain(title)} `; return kids.find((k) => [k.name, k.nickname].some((x) => x && plain(x).length > 1 && plain(x) !== 'con' && t.includes(` ${plain(x)} `))); };
