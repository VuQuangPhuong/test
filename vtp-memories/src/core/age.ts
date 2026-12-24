import { addDays, ymd } from './dates';

export interface Age { years: number; months: number; days: number; totalDays: number; before: boolean }

const parts = (s: string) => ymd(s).split('-').map(Number) as [number, number, number];
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayNo = (s: string) => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 864e5; };

/** Mốc tròn N tháng theo lịch; sinh ngày 31 thì tháng ngắn lấy ngày cuối tháng. */
export function monthiversary(birth: string, n: number): string {
  const [y, m, d] = parts(birth);
  const t = y * 12 + (m - 1) + n;
  const yy = Math.floor(t / 12), mm = (t % 12) + 1;
  return `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(Math.min(d, dim(yy, mm))).padStart(2, '0')}`;
}

/** Tuổi theo lịch thực tế – không chia 30 hay 365. */
export function ageAt(birth: string, at: string): Age {
  const total = dayNo(at) - dayNo(birth);
  if (total < 0) return { years: 0, months: 0, days: 0, totalDays: total, before: true };
  const [by, bm] = parts(birth), [ay, am] = parts(at);
  let n = (ay - by) * 12 + (am - bm);
  if (dayNo(monthiversary(birth, n)) > dayNo(at)) n--;
  return { years: Math.floor(n / 12), months: n % 12, days: dayNo(at) - dayNo(monthiversary(birth, n)), totalDays: total, before: false };
}

export function ageLabel(birth: string, at: string, name = 'Con'): string {
  if (!birth || !at) return '';
  const a = ageAt(birth, at);
  if (a.before) {
    const left = -a.totalDays;
    if (left > 300) return '';
    const w = Math.floor(left / 7);
    return w > 0 ? `Còn ${w} tuần nữa là gặp ${name.toLowerCase() === 'con' ? 'con' : name}` : `Còn ${left} ngày nữa là gặp ${name.toLowerCase() === 'con' ? 'con' : name}`;
  }
  if (a.totalDays === 0) return `Ngày ${name.toLowerCase() === 'con' ? 'con' : name} chào đời`;
  if (a.years === 0) {
    if (a.months === 0) return `${name} được ${a.days} ngày tuổi`;
    return a.days === 0 ? `${name} tròn ${a.months} tháng` : `${name} được ${a.months} tháng ${a.days} ngày`;
  }
  if (a.months === 0 && a.days === 0) return a.years === 1 ? 'Sinh nhật đầu tiên' : `Sinh nhật ${a.years} tuổi`;
  return a.months === 0 ? `${name} được ${a.years} tuổi` : `${name} được ${a.years} tuổi ${a.months} tháng`;
}

export interface GrowthChapter { key: string; title: string; from: string; to: string }

/** Chương theo tuổi. Những chương cần xác nhận (bước đi đầu tiên, đến trường) lấy từ cột mốc, không suy diễn. */
export function growthChapters(birth: string, until: string): GrowthChapter[] {
  const c: GrowthChapter[] = [
    { key: 'womb', title: 'Khi con còn trong bụng Mẹ', from: addDays(birth, -300), to: addDays(birth, -1) },
    { key: 'birth', title: 'Ngày con đến với thế giới', from: birth, to: birth },
    { key: 'days', title: 'Những ngày đầu tiên', from: addDays(birth, 1), to: addDays(birth, 7) },
    { key: 'm1', title: 'Tháng đầu tiên', from: addDays(birth, 8), to: monthiversary(birth, 1) },
  ];
  for (let i = 2; i <= 12; i++) c.push({ key: `m${i}`, title: `Tháng thứ ${i}`, from: addDays(monthiversary(birth, i - 1), 1), to: i === 12 ? addDays(monthiversary(birth, 12), -1) : monthiversary(birth, i) });
  c.push({ key: 'y1', title: 'Sinh nhật 1 tuổi', from: monthiversary(birth, 12), to: monthiversary(birth, 12) });
  let y = 1;
  while (y < 30 && addDays(monthiversary(birth, y * 12), 1) <= until) {
    c.push({ key: `y${y}+`, title: y === 1 ? 'Khi con 1 tuổi' : `Khi con ${y} tuổi`, from: y === 1 ? addDays(monthiversary(birth, 12), 1) : monthiversary(birth, y * 12), to: addDays(monthiversary(birth, (y + 1) * 12), -1) });
    y++;
  }
  return c.filter((x) => x.from <= until);
}

export const MILESTONE_IDEAS = ['Nụ cười đầu tiên', 'Lần đầu biết lật', 'Lần đầu biết bò', 'Chiếc răng đầu tiên', 'Lần đầu gọi Ba', 'Lần đầu gọi Mẹ', 'Những bước chân đầu tiên', 'Chuyến du lịch đầu tiên', 'Tết đầu tiên', 'Giáng sinh đầu tiên', 'Ngày đầu tiên đến trường'];
