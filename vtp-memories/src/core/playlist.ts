import type { Photo } from './types';
import { ratio } from './types';
import { hamming } from './hash';
import { pickBest } from './events';

export type Fx = 'fade' | 'crossfade' | 'slide' | 'zoom' | 'kenburns' | 'film' | 'page';
export type PortraitMode = 'blur' | 'two' | 'three' | 'black' | 'cream';
export interface CineOpts { sec: number; loop: boolean; shuffle: boolean; date: boolean; album: boolean; note: boolean; age: boolean; fx: Fx; portrait: PortraitMode; minutes: number }
export const CINE_DEFAULT: CineOpts = { sec: 5, loop: true, shuffle: false, date: true, album: true, note: true, age: false, fx: 'kenburns', portrait: 'blur', minutes: 0 };
export interface CineItem { photo: Photo; album?: string; note?: string }
export interface Slide { items: CineItem[]; sec: number }

/** Trộn nhiều album: bỏ ảnh trùng (cùng id, cùng file, hoặc gần như giống hệt). */
export function dedupe(items: CineItem[]): CineItem[] {
  const ids = new Set<string>(), sha = new Set<string>(), out: CineItem[] = [];
  const buckets = new Map<string, Photo[]>();
  for (const it of items) {
    const p = it.photo;
    if (ids.has(p.id) || (p.sha256 && sha.has(p.sha256))) continue;
    const ks = p.phash ? [0, 1, 2, 3].map((i) => i + p.phash.slice(i * 4, i * 4 + 4)) : [];
    if (ks.some((k) => buckets.get(k)?.some((q) => Math.abs(ratio(p) - ratio(q)) < 0.05 && hamming(p.phash, q.phash) <= 3))) continue;
    ids.add(p.id); if (p.sha256) sha.add(p.sha256);
    ks.forEach((k) => buckets.set(k, [...(buckets.get(k) ?? []), p]));
    out.push(it);
  }
  return out;
}
export function shuffled<T>(a: T[], rnd = Math.random): T[] { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j]!, x[i]!]; } return x; }

/** Ghép ảnh dọc theo nhóm; chế độ tổng hợp N phút chọn ảnh tiêu biểu trải đều thời gian. */
export function buildSlides(items: CineItem[], o: CineOpts, wide: boolean): Slide[] {
  let list = dedupe(items);
  if (o.minutes > 0) {
    const max = Math.max(1, Math.floor((o.minutes * 60) / o.sec));
    if (list.length > max) { const keep = new Set(pickBest(list.map((x) => x.photo), max).map((p) => p.id)); list = list.filter((x) => keep.has(x.photo.id)); }
  }
  if (o.shuffle) list = shuffled(list);
  const n = !wide ? 1 : o.portrait === 'two' ? 2 : o.portrait === 'three' ? 3 : 1;
  const out: Slide[] = [];
  const hold: CineItem[] = [];
  const flush = () => { if (hold.length) out.push({ items: hold.splice(0), sec: o.sec }); };
  for (const it of list) {
    if (n > 1 && ratio(it.photo) < 0.9 && it.photo.kind === 'image') { hold.push(it); if (hold.length === n) flush(); continue; }
    if (o.shuffle === false) flush();
    out.push({ items: [it], sec: it.photo.kind === 'video' ? Math.max(o.sec, Math.min(60, it.photo.durationSec ?? o.sec)) : o.sec });
  }
  flush();
  return out;
}
export const totalSec = (s: Slide[]) => s.reduce((a, x) => a + x.sec, 0);
