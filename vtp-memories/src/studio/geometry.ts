import type { El } from '@/core/types';
import { PAGE_H, PAGE_W } from '@/core/types';

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
export interface Box { x: number; y: number; w: number; h: number }
const rad = (d = 0) => (d * Math.PI) / 180;

/** Kéo giãn khung đã xoay: góc đối diện đứng yên trên màn hình. */
export function resize(e: Box & { rot?: number }, h: Handle, dx: number, dy: number, keep: boolean, min = 24): Box {
  const a = rad(e.rot), c = Math.cos(a), s = Math.sin(a);
  const lx = dx * c + dy * s, ly = -dx * s + dy * c;
  const sx = h.includes('e') ? 1 : h.includes('w') ? -1 : 0, sy = h.includes('s') ? 1 : h.includes('n') ? -1 : 0;
  let w = Math.max(min, e.w + lx * sx), hh = Math.max(min, e.h + ly * sy);
  if (keep && sx && sy) { const k = Math.max(w / e.w, hh / e.h); w = Math.max(min, e.w * k); hh = (w * e.h) / e.w; }
  const ox = ((w - e.w) / 2) * sx, oy = ((hh - e.h) / 2) * sy;
  const cx = e.x + e.w / 2 + ox * c - oy * s, cy = e.y + e.h / 2 + ox * s + oy * c;
  return { x: cx - w / 2, y: cy - hh / 2, w, h: hh };
}
export function snap(b: Box, others: El[], tol: number): { x: number; y: number; gx: number[]; gy: number[] } {
  const X = [0, 60, PAGE_W / 2, PAGE_W - 60, PAGE_W], Y = [0, 60, PAGE_H / 2, PAGE_H - 60, PAGE_H];
  for (const o of others) if (!o.rot) { X.push(o.x, o.x + o.w / 2, o.x + o.w); Y.push(o.y, o.y + o.h / 2, o.y + o.h); }
  const best = (vals: number[], lines: number[]) => { let d = tol + 1, off = 0, g: number[] = []; for (const v of vals) for (const l of lines) { const q = Math.abs(l - v); if (q < d) { d = q; off = l - v; g = [l]; } } return d <= tol ? { off, g } : { off: 0, g: [] as number[] }; };
  const x = best([b.x, b.x + b.w / 2, b.x + b.w], X), y = best([b.y, b.y + b.h / 2, b.y + b.h], Y);
  return { x: b.x + x.off, y: b.y + y.off, gx: x.g, gy: y.g };
}
export function rotateTo(e: Box, px: number, py: number): number {
  const d = (Math.atan2(py - (e.y + e.h / 2), px - (e.x + e.w / 2)) * 180) / Math.PI + 90;
  const n = ((((d + 180) % 360) + 360) % 360) - 180;
  const near = Math.round(n / 45) * 45;
  return Math.abs(n - near) < 4 ? near : Math.round(n * 10) / 10;
}
