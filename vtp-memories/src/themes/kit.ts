import type { El, FrameKind, Photo, PhotoEl, ShapeEl, StickerEl, TextEl } from '@/core/types';
import { PAGE_H, PAGE_W, ratio } from '@/core/types';
import { fitSize } from './fonts';

let n = 0;
export const eid = () => 'e' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5);

export const T = (text: string, x: number, y: number, w: number, h: number, o: Partial<TextEl> = {}): TextEl =>
  ({ id: eid(), type: 'text', text, x, y, w, h, font: 'viet', size: 26, color: '#292724', lh: 1.45, ...o });
/** Chữ tự co cho vừa khung. */
export const TF = (text: string, x: number, y: number, w: number, h: number, max: number, o: Partial<TextEl> = {}): TextEl => {
  const lh = o.lh ?? 1.2;
  return T(text, x, y, w, h, { ...o, lh, size: fitSize(text, o.font ?? 'viet', w, h, max, 16, lh, o.ls ?? 0, o.upper) });
};
export const S = (name: string, x: number, y: number, s: number, color: string, color2?: string, rot = 0, opacity = 1): StickerEl =>
  ({ id: eid(), type: 'sticker', name, x, y, w: s, h: s, color, color2, rot, opacity });
export const R = (x: number, y: number, w: number, h: number, fill?: string, o: Partial<ShapeEl> = {}): ShapeEl =>
  ({ id: eid(), type: 'shape', shape: 'rect', x, y, w, h, fill, ...o });
export const LINE = (x: number, y: number, w: number, color: string, sw = 1.5, rot = 0): ShapeEl =>
  ({ id: eid(), type: 'shape', shape: 'line', x, y, w, h: Math.max(sw, 2), stroke: color, sw, rot });
export const THREAD = (x: number, y: number, w: number, color: string, rot = 0): ShapeEl =>
  ({ id: eid(), type: 'shape', shape: 'thread', x, y, w, h: 6, stroke: color, sw: 2.5, rot });
export const TAPE = (x: number, y: number, w: number, color: string, rot = 0): ShapeEl =>
  ({ id: eid(), type: 'shape', shape: 'tape', x, y, w, h: 34, fill: color, rot, opacity: 0.82 });

/** Phần ảnh còn nhìn thấy khi lấp đầy khung tỷ lệ fr. */
export const visible = (pr: number, fr: number) => (pr > fr ? fr / pr : pr / fr);
/** Mép trang trí của khung làm thay đổi tỷ lệ vùng ảnh thật. */
export function frameInset(f: FrameKind, w: number, h: number): { l: number; t: number; r: number; b: number } {
  const m = Math.min(w, h);
  switch (f) {
    case 'mat': return { l: m * 0.06, t: m * 0.06, r: m * 0.06, b: m * 0.06 };
    case 'polaroid': return { l: m * 0.05, t: m * 0.05, r: m * 0.05, b: m * 0.17 };
    case 'film': return { l: m * 0.02, t: m * 0.1, r: m * 0.02, b: m * 0.1 };
    case 'stamp': return { l: m * 0.06, t: m * 0.06, r: m * 0.06, b: m * 0.06 };
    default: return { l: 0, t: 0, r: 0, b: 0 };
  }
}
export function innerRatio(f: FrameKind, w: number, h: number) {
  const i = frameInset(f, w, h);
  return (w - i.l - i.r) / (h - i.t - i.b);
}

export const MIN_VISIBLE = 0.8;
/**
 * Đặt ảnh vào khung mà không cắt mất chủ thể: nếu phải cắt quá 20% thì
 * thu khung lại theo đúng tỷ lệ ảnh thay vì cắt ảnh.
 */
export function P(p: Photo | undefined, x: number, y: number, w: number, h: number, frame: FrameKind = 'none', o: Partial<PhotoEl> & { ax?: number; ay?: number; force?: boolean } = {}): PhotoEl {
  const { ax = 0.5, ay = 0.5, force, ...rest } = o;
  if (p && !force && frame !== 'circle' && visible(ratio(p), innerRatio(frame, w, h)) < MIN_VISIBLE) {
    const r = ratio(p);
    let nw = w, nh = h;
    // Lặp vài lần vì viền khung phụ thuộc kích thước khung.
    for (let i = 0; i < 6; i++) {
      const ins = frameInset(frame, nw, nh);
      const px = ins.l + ins.r, py = ins.t + ins.b;
      if ((w - px) / r + py <= h) { nw = w; nh = (w - px) / r + py; } else { nh = h; nw = (h - py) * r + px; }
    }
    x += (w - nw) * ax; y += (h - nh) * ay; w = nw; h = nh;
  }
  return { id: eid(), type: 'photo', photoId: p?.id ?? null, x, y, w, h, frame, cx: p?.focalX ?? 0.5, cy: p?.focalY ?? 0.42, zoom: 1, ...rest };
}
/** Ảnh tràn trang; nếu tỷ lệ quá lệch thì giữ trọn chiều ngang và để nền chỗ còn lại. */
export function BLEED(p: Photo | undefined, y = 0, h = PAGE_H, anchor: 'top' | 'middle' = 'top'): PhotoEl {
  if (p && visible(ratio(p), PAGE_W / h) < 0.72) {
    const ph = Math.min(h, PAGE_W / ratio(p));
    const pw = Math.min(PAGE_W, h * ratio(p));
    return P(p, (PAGE_W - pw) / 2, anchor === 'top' ? y : y + (h - ph) / 2, pw, ph, 'none', { force: true });
  }
  return P(p, 0, y, PAGE_W, h, 'none', { force: true });
}

/* ---------- Bố cục giữ nguyên tỷ lệ ảnh ---------- */
export interface Box { x: number; y: number; w: number; h: number }
export function rowFit(b: Box, rs: number[], gap: number): Box[] {
  const sum = rs.reduce((a, c) => a + c, 0);
  let h = (b.w - gap * (rs.length - 1)) / sum;
  if (h > b.h) h = b.h;
  const tw = h * sum + gap * (rs.length - 1);
  let x = b.x + (b.w - tw) / 2;
  const y = b.y + (b.h - h) / 2;
  return rs.map((r) => { const o = { x, y, w: r * h, h }; x += r * h + gap; return o; });
}
export function rowsFit(b: Box, rows: number[][], gap: number): Box[] {
  const f = (w: number) => rows.map((rs) => (w - gap * (rs.length - 1)) / rs.reduce((a, c) => a + c, 0));
  let w = b.w, hs = f(w);
  const total = (h: number[]) => h.reduce((a, c) => a + c, 0) + gap * (rows.length - 1);
  if (total(hs) > b.h) {
    let lo = 0, hi = b.w;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (total(f(mid)) > b.h) hi = mid; else lo = mid; }
    w = lo; hs = f(w);
  }
  let y = b.y + (b.h - total(hs)) / 2;
  const out: Box[] = [];
  rows.forEach((rs, i) => { let x = b.x + (b.w - w) / 2; rs.forEach((r) => { out.push({ x, y, w: r * hs[i]!, h: hs[i]! }); x += r * hs[i]! + gap; }); y += hs[i]! + gap; });
  return out;
}
/**
 * Thử mọi cách chia hàng. Có ảnh chính (`hero`) thì ưu tiên cách làm ảnh đó lớn hơn hẳn,
 * các ảnh còn lại làm nền kể chuyện; không có thì giữ các ảnh đều nhau.
 */
export function bestRows(b: Box, rs: number[], gap: number, hero = -1): Box[] {
  const n = rs.length;
  let best: Box[] = [], score = -1;
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const rows: number[][] = [[rs[0]!]];
    for (let i = 1; i < n; i++) { if (mask & (1 << (i - 1))) rows.push([]); rows[rows.length - 1]!.push(rs[i]!); }
    const o = rowsFit(b, rows, gap);
    const areas = o.map((q) => q.w * q.h);
    const sum = areas.reduce((a, c) => a + c, 0);
    const top = Math.max(...areas), fill = sum / (b.w * b.h);
    const s = hero >= 0 ? 0.6 * fill + areas[hero]! / top + 0.4 * (areas[hero]! / sum) : fill + 0.35 * (Math.min(...areas) / top);
    if (s > score) { score = s; best = o; }
  }
  return best;
}
export const isEl = (e: El | null | undefined | false): e is El => !!e;
