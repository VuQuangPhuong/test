import type { BookPage, El, PhotoEl, TextEl, Variant } from '@/core/types';
import { PAGE_H, PAGE_W } from '@/core/types';
import { fontCss } from '@/themes/fonts';
import { frameInset } from '@/themes/kit';
import { stickerDoc } from '@/themes/stickers';

export type GetBlob = (photoId: string, v: Variant) => Promise<Blob | null>;
const loadImg = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
type Ctx = CanvasRenderingContext2D;

function clip(c: Ctx, e: PhotoEl, x: number, y: number, w: number, h: number) {
  c.beginPath();
  if (e.frame === 'circle') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (e.frame === 'arch') { const ry = h * 0.4; c.moveTo(x, y + h); c.lineTo(x, y + ry); c.ellipse(x + w / 2, y + ry, w / 2, ry, 0, Math.PI, 0); c.lineTo(x + w, y + h); c.closePath(); }
  else if (e.frame === 'rounded') c.roundRect(x, y, w, h, 14);
  else c.rect(x, y, w, h);
  c.clip();
}
export function wrapText(c: Ctx, t: TextEl): string[] {
  const out: string[] = [];
  for (const para of (t.upper ? t.text.toLocaleUpperCase('vi') : t.text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) { const n = line ? line + ' ' + word : word; if (line && c.measureText(n).width > t.w) { out.push(line); line = word; } else line = n; }
    out.push(line);
  }
  return out;
}
async function drawPhoto(c: Ctx, e: PhotoEl, get: GetBlob, v: Variant) {
  const i = frameInset(e.frame, e.w, e.h), x = i.l, y = i.t, w = e.w - i.l - i.r, h = e.h - i.t - i.b;
  if (['mat', 'polaroid', 'stamp'].includes(e.frame)) { c.save(); c.shadowColor = 'rgba(60,40,25,.28)'; c.shadowBlur = 12; c.shadowOffsetY = 4; c.fillStyle = '#FFFEFA'; c.fillRect(0, 0, e.w, e.h); c.restore(); }
  if (e.frame === 'film') { c.fillStyle = '#1B1613'; c.fillRect(0, 0, e.w, e.h); }
  const b = e.photoId ? await get(e.photoId, v) : null;
  if (!b) return;
  const im = await createImageBitmap(b, { imageOrientation: 'from-image' }).catch(() => null);
  if (!im) return;
  c.save(); clip(c, e, x, y, w, h);
  const vw = e.spread ? w * 2 : w, s = (e.fit === 'contain' ? Math.min(vw / im.width, h / im.height) : Math.max(vw / im.width, h / im.height)) * e.zoom;
  const dw = im.width * s, dh = im.height * s, base = s / e.zoom, bw = im.width * base, bh = im.height * base;
  // Cùng công thức với object-position + transform-origin ở giao diện.
  const px = (vw - bw) * e.cx, py = (h - bh) * e.cy, ox = vw * e.cx, oy = h * e.cy;
  c.drawImage(im, x + ox - (ox - px) * e.zoom - (e.spread === 'right' ? w : 0), y + oy - (oy - py) * e.zoom, dw, dh);
  c.restore(); im.close();
}
async function drawEl(c: Ctx, e: El, get: GetBlob, v: Variant) {
  c.save(); c.globalAlpha = e.opacity ?? 1;
  c.translate(e.x + e.w / 2, e.y + e.h / 2); if (e.rot) c.rotate((e.rot * Math.PI) / 180); c.translate(-e.w / 2, -e.h / 2);
  if (e.type === 'photo') await drawPhoto(c, e, get, v);
  else if (e.type === 'sticker') c.drawImage(await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(stickerDoc(e.name, e.color, e.color2, 800))), 0, 0, e.w, e.h);
  else if (e.type === 'text') {
    const font = `${e.italic ? 'italic ' : ''}${e.weight ?? 400} ${e.size}px ${fontCss(e.font)}`;
    await document.fonts.load(font, e.text || 'a').catch(() => []);
    c.font = font; c.fillStyle = e.color; c.textBaseline = 'alphabetic'; c.letterSpacing = `${e.ls ?? 0}px`;
    const lh = e.size * (e.lh ?? 1.45), ls = wrapText(c, e), m = c.measureText('Hg'), asc = m.fontBoundingBoxAscent, des = m.fontBoundingBoxDescent;
    let y = e.valign === 'bottom' ? e.h - ls.length * lh : e.valign === 'middle' ? (e.h - ls.length * lh) / 2 : 0;
    for (const l of ls) { const w = c.measureText(l).width; c.fillText(l, e.align === 'center' ? (e.w - w) / 2 : e.align === 'right' ? e.w - w : 0, y + (lh - (asc + des)) / 2 + asc); y += lh; }
  } else if (e.shape === 'line') { c.fillStyle = e.stroke ?? '#000'; c.fillRect(0, 0, e.w, e.sw ?? 2); }
  else if (e.shape === 'thread') { c.strokeStyle = e.stroke ?? '#D9A7A0'; c.lineWidth = e.sw ?? 2.5; c.lineCap = 'round'; c.setLineDash([13, 8]); c.beginPath(); c.moveTo(0, e.h / 2); c.lineTo(e.w, e.h / 2); c.stroke(); }
  else {
    c.beginPath(); if (e.shape === 'ellipse') c.ellipse(e.w / 2, e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2); else c.roundRect(0, 0, e.w, e.h, e.radius ?? 0);
    if (e.fill) { if (e.fill.startsWith('fade:')) { const g = c.createLinearGradient(0, 0, 0, e.h); g.addColorStop(0, e.fill.slice(5) + '00'); g.addColorStop(1, e.fill.slice(5)); c.fillStyle = g; } else c.fillStyle = e.fill; c.fill(); }
    if (e.stroke) { c.strokeStyle = e.stroke; c.lineWidth = e.sw ?? 1; c.stroke(); }
  }
  c.restore();
}
function texture(c: Ctx, p: BookPage) {
  if (p.texture === 'none' || p.texture === 'film') return;
  c.save();
  if (p.texture === 'grid') { c.strokeStyle = 'rgba(80,110,100,.13)'; c.lineWidth = 1; for (let x = 0; x <= PAGE_W; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, PAGE_H); c.stroke(); } for (let y = 0; y <= PAGE_H; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(PAGE_W, y); c.stroke(); } }
  else if (p.texture === 'dots') { c.fillStyle = 'rgba(120,90,80,.16)'; for (let x = 20; x < PAGE_W; x += 40) for (let y = 20; y < PAGE_H; y += 40) { c.beginPath(); c.arc(x, y, 2.2, 0, 7); c.fill(); } }
  else if (p.texture === 'lines') { c.fillStyle = 'rgba(120,90,70,.12)'; for (let y = 47; y < PAGE_H; y += 48) c.fillRect(0, y, PAGE_W, 1); }
  else {
    const n = document.createElement('canvas'); n.width = n.height = 260; const x = n.getContext('2d')!, d = x.createImageData(260, 260), k = p.texture === 'kraft' ? 34 : 14;
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 80; d.data[i + 1] = 56; d.data[i + 2] = 36; d.data[i + 3] = Math.random() * k; }
    x.putImageData(d, 0, 0); c.fillStyle = c.createPattern(n, 'repeat')!; c.fillRect(0, 0, PAGE_W, PAGE_H);
  }
  c.restore();
}
export async function renderPage(p: BookPage, scale: number, get: GetBlob, v: Variant): Promise<HTMLCanvasElement> {
  const k = document.createElement('canvas'); k.width = Math.round(PAGE_W * scale); k.height = Math.round(PAGE_H * scale);
  const c = k.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.scale(scale, scale);
  c.beginPath(); c.rect(0, 0, PAGE_W, PAGE_H); c.clip();
  c.fillStyle = p.bg; c.fillRect(0, 0, PAGE_W, PAGE_H); texture(c, p);
  for (const e of p.els) await drawEl(c, e, get, v);
  return k;
}
export const canvasBlob = (c: HTMLCanvasElement, type = 'image/jpeg', q = 0.92) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Không xuất được trang'))), type, q));
