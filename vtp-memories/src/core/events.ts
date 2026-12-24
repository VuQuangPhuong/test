import type { Photo } from './types';
import { minutesBetween, ymd } from './dates';

export interface EventSuggestion { photoIds: string[]; startAt: string; endAt: string; title: string; place?: string }

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

/** Tên trung tính, chỉ dựa trên giờ/ngày – không khẳng định điều chưa biết. */
export function neutralTitle(startAt: string, endAt: string): string {
  if (!startAt) return 'Những bức ảnh chưa rõ ngày';
  const days = Math.round((Date.parse(ymd(endAt)) - Date.parse(ymd(startAt))) / 864e5) + 1;
  if (days > 1) return `${days} ngày bên nhau`;
  const h = Number(startAt.slice(11, 13));
  const wd = new Date(ymd(startAt) + 'T00:00:00Z').getUTCDay();
  const part = h < 5 ? 'Một đêm' : h < 11 ? 'Một buổi sáng' : h < 14 ? 'Một buổi trưa' : h < 18 ? 'Một buổi chiều' : 'Một buổi tối';
  return wd === 0 || wd === 6 ? `${part} cuối tuần` : part;
}

/**
 * Gom ảnh gần nhau về thời gian (≤ gapMin) và địa điểm (≤ km).
 * Nhịp chụp dày thì khoảng cách cho phép co lại, nhịp thưa thì nới ra.
 */
export function clusterEvents(photos: Photo[], opts: { gapMin?: number; km?: number; gps?: Map<string, { lat: number; lng: number }> } = {}): EventSuggestion[] {
  const gap = opts.gapMin ?? 180, km = opts.km ?? 25;
  const dated = photos.filter((p) => p.takenAt && p.takenSource !== 'mtime' && p.takenSource !== 'unknown').sort((a, b) => (a.takenAt < b.takenAt ? -1 : a.takenAt > b.takenAt ? 1 : 0));
  const out: Photo[][] = [];
  let cur: Photo[] = [];
  for (const p of dated) {
    const last = cur[cur.length - 1];
    if (last) {
      const g = minutesBetween(last.takenAt, p.takenAt);
      const a = opts.gps?.get(last.id), b = opts.gps?.get(p.id);
      const near = a && b ? haversineKm(a, b) <= km : true;
      const samePlace = !!last.place && last.place === p.place;
      const limit = samePlace && ymd(last.takenAt) !== ymd(p.takenAt) ? 24 * 60 : gap;
      if (g > limit || !near) { out.push(cur); cur = []; }
    }
    cur.push(p);
  }
  if (cur.length) out.push(cur);
  return out.map((g) => {
    const places = new Map<string, number>();
    g.forEach((p) => p.place && places.set(p.place, (places.get(p.place) ?? 0) + 1));
    const place = [...places].sort((a, b) => b[1] - a[1])[0]?.[0];
    const startAt = g[0]!.takenAt, endAt = g[g.length - 1]!.takenAt;
    const base = neutralTitle(startAt, endAt);
    return { photoIds: g.map((p) => p.id), startAt, endAt, place, title: place ? `${base} ở ${place}` : base };
  });
}

/** Ngày này năm xưa: cùng ngày-tháng ở các năm trước (29/02 → 28/02 năm thường). */
export function onThisDay(photos: Photo[], today: string): { year: number; ago: number; photos: Photo[] }[] {
  const y = Number(today.slice(0, 4));
  const map = new Map<number, Photo[]>();
  for (const p of photos) {
    if (!p.takenAt || p.takenSource === 'mtime') continue;
    const py = Number(p.takenAt.slice(0, 4));
    if (py >= y) continue;
    const md = p.takenAt.slice(5, 10);
    const leap = md === '02-29' && today.slice(5) === '02-28' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0));
    if (md === today.slice(5) || leap) map.set(py, [...(map.get(py) ?? []), p]);
  }
  return [...map].sort((a, b) => b[0] - a[0]).map(([year, ph]) => ({ year, ago: y - year, photos: ph }));
}

/** Chọn ảnh tiêu biểu: ưu tiên yêu thích, phân bố đều theo thời gian, giữ đúng thứ tự. */
export function pickBest(photos: Photo[], n: number): Photo[] {
  if (photos.length <= n) return photos.slice();
  const score = (p: Photo) => (p.favorite ? 4 : 0) + (p.caption ? 1 : 0) + (p.focalSet ? 0.5 : 0) + Math.min(1, (p.w * p.h) / 12e6);
  const out: Photo[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * photos.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * photos.length) / n));
    out.push(photos.slice(a, b).reduce((m, p) => (score(p) > score(m) ? p : m)));
  }
  return out;
}

export function suggestCover(photos: Photo[]): Photo | undefined {
  const s = (p: Photo) => (p.favorite ? 5 : 0) + (p.kind === 'image' ? 2 : 0) + Math.min(2, (p.w * p.h) / 8e6) + (p.focalSet ? 1 : 0);
  return photos.length ? photos.reduce((m, p) => (s(p) > s(m) ? p : m)) : undefined;
}
