// Vùng sửa ảnh: chọn, kéo, co giãn, xoay layer bằng chuột, cảm ứng và bàn phím.
import { S, page, layer, commit, touch } from './state.js';
import { drawPage, photoFit, layoutText, ensureFonts } from './render.js';
import { dims } from './store.js';

const $ = id => document.getElementById(id);
let M = 44;
let k = 3, zoom = 1, raf = 0, guides = [], drag = null, hooks = {};
const ptr = new Map();
const accent = () => getComputedStyle($('over')).color;

export function draw() { if (!raf) raf = requestAnimationFrame(paint); }
function paint() {
  raf = 0;
  const p = page(), st = $('stage'), base = $('base'), over = $('over'), wrap = $('wrap');
  wrap.hidden = !p; if (!p) return;
  M = innerWidth <= 900 ? 28 : 44; base.style.left = base.style.top = M + 'px';
  const fit = Math.min((st.clientWidth - 24) / p.w, (st.clientHeight - 24) / p.h);
  k = Math.max(.6, Math.min((st.clientWidth - 2 * M) / p.w, (st.clientHeight - 2 * M) / p.h, fit)) * zoom;
  const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.round(p.w * k), h = Math.round(p.h * k);
  const size = (c, a, b) => { const x = Math.round(a * dpr), y = Math.round(b * dpr); if (c.width !== x || c.height !== y) { c.width = x; c.height = y; } c.style.width = a + 'px'; c.style.height = b + 'px'; };
  size(base, w, h); size(over, w + 2 * M, h + 2 * M);
  wrap.style.width = w + 2 * M + 'px'; wrap.style.height = h + 2 * M + 'px';
  drawPage(base.getContext('2d'), p, w * dpr / p.w, { edit: true });
  const g = over.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, over.width, over.height); g.translate(M, M);
  const c = accent(), l = layer();
  g.strokeStyle = c; g.lineWidth = 1;
  for (const [ax, v] of guides) { g.beginPath(); if (ax === 'x') { g.moveTo(v * k, 0); g.lineTo(v * k, h); } else { g.moveTo(0, v * k); g.lineTo(w, v * k); } g.stroke(); }
  if (l && !l.hidden) {
    const box = corners(l).map(q => [q[0] * k, q[1] * k]);
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; poly(g, box); g.lineWidth = 1.5; g.strokeStyle = c; poly(g, box);
    if (!l.locked) for (const [name, x, y] of handles(l)) {
      g.beginPath(); g.fillStyle = name === 'rot' ? c : '#fff'; g.strokeStyle = c; g.lineWidth = 2;
      g.arc(x * k, y * k, name.length === 1 ? 4.5 : 6.5, 0, 7); g.fill(); g.stroke();
    }
  }
  ensureFonts(p).then(n => n && draw());
}
const poly = (g, q) => { g.beginPath(); q.forEach(a => g.lineTo(...a)); g.closePath(); g.stroke(); };
const ax = l => { const r = (l.rot || 0) * Math.PI / 180; return [Math.cos(r), Math.sin(r)]; };
const at = (l, sx, sy, out = 0) => { const [c, s] = ax(l), x = sx * l.w / 2, y = sy * l.h / 2 - out; return [l.x + x * c - y * s, l.y + x * s + y * c]; };
const corners = l => [at(l, -1, -1), at(l, 1, -1), at(l, 1, 1), at(l, -1, 1)];
const DIR = { nw: [-1, -1], ne: [1, -1], se: [1, 1], sw: [-1, 1], n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
function handles(l) {
  const R = M > 30 ? 24 : 19;
  const list = ['nw', 'ne', 'se', 'sw', ...(l.type === 'image' ? [] : ['n', 'e', 's', 'w'])].map(n => [n, ...at(l, ...DIR[n])]);
  const [, top] = at(l, 0, -1, R / k);
  list.push(['rot', ...(top * k < -M + 6 ? at(l, 0, 1, -R / k) : at(l, 0, -1, R / k))]);
  return list;
}
const pos = e => { const r = $('over').getBoundingClientRect(); return [(e.clientX - r.left - M) / k, (e.clientY - r.top - M) / k]; };
const inside = (l, [x, y], pad = 0) => { const [c, s] = ax(l), dx = x - l.x, dy = y - l.y; return Math.abs(dx * c + dy * s) <= l.w / 2 + pad && Math.abs(-dx * s + dy * c) <= l.h / 2 + pad; };
function pick(p) {
  const L = page().layers.filter(l => !l.hidden && !l.locked).reverse(), cur = layer();
  const small = L.find(l => l.type !== 'photo' && !(l.type === 'rect' && !l.fill) && inside(l, p, l.w < 8 ? 2 : 0));
  return small || (cur && L.includes(cur) && inside(cur, p) ? cur : L.find(l => inside(l, p)));
}
export function select(id, focus) { S.sel = id; draw(); hooks.select?.(focus); }

function down(e) {
  if (!page() || e.button > 1) return;
  $('over').focus({ preventScroll: true });
  $('over').setPointerCapture(e.pointerId); ptr.set(e.pointerId, pos(e)); e.preventDefault();
  let l = layer(); const p = pos(e);
  if (ptr.size === 2 && l && !l.locked) { const [a, b] = [...ptr.values()]; drag = { mode: 'pinch', o: { ...l }, d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; return; }
  if (l && !l.locked && !l.hidden) {
    const r = (e.pointerType === 'mouse' ? 10 : 20) / k;
    const h = handles(l).map(q => [q[0], Math.hypot(q[1] - p[0], q[2] - p[1])]).filter(q => q[1] < r).sort((a, b) => a[1] - b[1])[0];
    if (h) { drag = { mode: h[0] === 'rot' ? 'rot' : 'size', h: h[0], p, o: { ...l } }; return; }
  }
  l = pick(p);
  if ((l?.id || null) !== S.sel) select(l?.id || null);
  if (l) drag = { mode: l.type === 'photo' && !S.frame ? 'pan' : 'move', p, o: { ...l } };
}
function resize(l, o, h, p, free) {
  const [sx, sy] = DIR[h], [c, s] = ax(o), A = at(o, -sx, -sy), dx = p[0] - A[0], dy = p[1] - A[1];
  let w = sx ? Math.max(3, (dx * c + dy * s) * sx) : o.w, hh = sy ? Math.max(3, (-dx * s + dy * c) * sy) : o.h;
  if (sx && sy && !free) { const f = Math.max(3 / Math.min(o.w, o.h), (w * o.w + hh * o.h) / (o.w ** 2 + o.h ** 2)); w = o.w * f; hh = o.h * f; if (l.type === 'text') l.size = o.size * f; }
  l.w = w; l.h = hh;
  l.x = A[0] + c * sx * w / 2 - s * sy * hh / 2; l.y = A[1] + s * sx * w / 2 + c * sy * hh / 2;
}
function move(e) {
  if (!ptr.has(e.pointerId)) { if (e.pointerType === 'mouse' && page()) cursor(pos(e)); return; }
  const p = pos(e); ptr.set(e.pointerId, p);
  const l = layer(); if (!drag || !l) return;
  const o = drag.o, d = [p[0] - drag.p?.[0], p[1] - drag.p?.[1]];
  if (!drag.on && drag.mode !== 'pinch') { if (Math.hypot(...d) * k < 3) return; drag.on = true; }
  drag.on = true;
  if (drag.mode === 'pinch') {
    if (ptr.size < 2) return;
    const [a, b] = [...ptr.values()], f = Math.hypot(a[0] - b[0], a[1] - b[1]) / drag.d;
    if (l.type === 'photo') l.zoom = Math.min(5, Math.max(1, o.zoom * f));
    else { scale(l, o, f); if (l.type === 'image') l.rot = Math.round((o.rot || 0) + (Math.atan2(b[1] - a[1], b[0] - a[0]) - drag.a) * 180 / Math.PI); }
  } else if (drag.mode === 'pan') {
    const D = l.src && dims(l.src); if (!D) return;
    const f = photoFit(o, D), [c, s] = ax(o), x = (d[0] * c + d[1] * s) * (o.flipX ? -1 : 1), y = (-d[0] * s + d[1] * c) * (o.flipY ? -1 : 1), lim = v => Math.max(-1, Math.min(1, v));
    if (f.sx > .01) l.px = lim((o.px || 0) + x / f.sx); if (f.sy > .01) l.py = lim((o.py || 0) + y / f.sy);
  } else if (drag.mode === 'rot') {
    const a = Math.atan2(p[0] - o.x, -(p[1] - o.y)), a0 = Math.atan2(drag.p[0] - o.x, -(drag.p[1] - o.y));
    let r = (o.rot || 0) + (a - a0) * 180 / Math.PI; r = ((r + 540) % 360) - 180;
    for (const q of [-180, -90, 0, 90, 180]) if (Math.abs(r - q) < 3) r = q;
    l.rot = Math.round(r) === -180 ? 180 : Math.round(r);
  } else if (drag.mode === 'size') resize(l, o, drag.h, p, l.type === 'rect' || l.type === 'photo' || l.type === 'zigzag');
  else {
    l.x = o.x + d[0]; l.y = o.y + d[1]; guides = [];
    const P = page(), t = 6 / k;
    for (const [q, half, full] of [['x', l.w / 2, P.w], ['y', l.h / 2, P.h]]) {
      if (l.rot % 180) continue;
      let best = [t, 0, 0];
      for (const g of [0, full / 2, full]) for (const off of [-half, 0, half]) { const m = g - (l[q] + off); if (Math.abs(m) < Math.abs(best[0])) best = [m, g, 1]; }
      if (best[2]) { l[q] += best[0]; guides.push([q, best[1]]); }
    }
  }
  touch(l); draw();
}
function up(e) {
  ptr.delete(e.pointerId);
  if (drag?.on) { guides = []; drag = null; draw(); commit(); } else if (!ptr.size) drag = null;
}
function cursor(p) {
  const l = layer(), o = $('over'); let c = 'default';
  const h = l && !l.locked && !l.hidden && handles(l).find(q => Math.hypot(q[1] - p[0], q[2] - p[1]) < 10 / k);
  if (h) c = h[0] === 'rot' ? 'grab' : { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' }[h[0]];
  else { const q = pick(p); if (q) c = q.type === 'photo' && !S.frame ? 'grab' : 'move'; }
  o.style.cursor = c;
}
export function scale(l, o, f) { f = Math.max(f, 3 / Math.max(o.w, o.h)); l.w = o.w * f; l.h = o.h * f; if (l.type === 'text') l.size = o.size * f; }
let wt;
function wheel(e) {
  const l = layer();
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); return; }
  if (zoom > 1.01 || !l || l.locked || !inside(l, pos(e))) return;
  e.preventDefault(); const f = e.deltaY < 0 ? 1.05 : 1 / 1.05;
  if (l.type === 'photo') l.zoom = Math.min(5, Math.max(1, (l.zoom || 1) * f)); else if (l.type === 'rect' || l.type === 'zigzag') return; else scale(l, { ...l }, f);
  touch(l); draw(); clearTimeout(wt); wt = setTimeout(commit, 350);
}
export function setZoom(z) { zoom = Math.max(.5, Math.min(6, z)); $('zoomv').textContent = Math.round(zoom * 100) + '%'; draw(); }
export const getZoom = () => zoom;
export function init(h) {
  hooks = h; const o = $('over');
  o.addEventListener('pointerdown', down); o.addEventListener('pointermove', move);
  o.addEventListener('pointerup', up); o.addEventListener('pointercancel', up);
  o.addEventListener('dblclick', e => { const l = pick(pos(e)); if (l) { select(l.id, l.type === 'text'); } });
  $('stage').addEventListener('wheel', wheel, { passive: false });
  $('stage').addEventListener('pointerdown', e => { if (e.target === $('stage')) select(null); });
  new ResizeObserver(draw).observe($('stage'));
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
export { layoutText };
