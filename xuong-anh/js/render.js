// Vẽ một trang từ danh sách layer. Dùng chung cho màn hình sửa, ảnh nhỏ, file in và PSD.
// Tọa độ tính bằng milimét; x, y là tâm layer.
import { preview, dims } from './store.js';

export const FONTS = ['Charm', 'Dancing Script', 'Style Script', 'Great Vibes', 'Alex Brush', 'Charmonman', 'Grechen Fuemen', 'Pacifico', 'Lobster', 'Patrick Hand', 'Mali', 'Itim', 'Sriracha', 'Fuzzy Bubbles', 'Playfair Display', 'Be Vietnam Pro'].map(name => ({ name }));
const REF = 12;                              // px/mm dùng để ngắt dòng, giữ nguyên ở mọi độ phân giải
const probe = document.createElement('canvas').getContext('2d');
export const fontCss = (l, px) => `${l.italic ? 'italic ' : ''}${l.bold ? 700 : 400} ${px}px "${l.font}", "Be Vietnam Pro", sans-serif`;

// Font web chỉ tải khi cần, nên phải gọi tải trước khi vẽ lên canvas.
export async function ensureFonts(page) {
  const want = new Set(page.layers.filter(l => l.type === 'text').map(l => fontCss(l, 20))), miss = [...want].filter(f => !ready.has(f));
  await Promise.all(miss.map(f => Promise.all([document.fonts.load(f, 'aA1'), document.fonts.load(f, 'ấđợ')]).catch(() => {})));
  miss.forEach(f => ready.add(f));
  if (miss.length) memo.clear();
  return miss.length > 0;
}
const ready = new Set();
export const forgetFonts = () => { ready.clear(); memo.clear(); };

const memo = new Map();
export function layoutText(l) {
  const key = [l.text, l.font, l.size, l.w, l.fit ? l.h : 0, l.bold, l.italic, l.lh].join('|');
  if (memo.has(key)) return memo.get(key);
  const lh = l.lh || 1.2;
  const run = size => {
    probe.font = fontCss(l, size * REF);
    const max = l.w * REF, lines = [];
    let wide = false;
    for (const para of String(l.text || '').split('\n')) {
      let cur = '';
      for (const word of para.split(' ')) {
        const t = cur ? cur + ' ' + word : word;
        if (cur && probe.measureText(t).width > max) { lines.push(cur); cur = word; } else cur = t;
        if (probe.measureText(cur).width > max * 1.002) wide = true;
      }
      lines.push(cur);
    }
    return { lines, wide };
  };
  let size = l.size, r = run(size);
  if (l.fit) while (size > 1.6 && (r.wide || r.lines.length * size * lh > l.h + .01)) { size *= .96; r = run(size); }
  probe.font = fontCss(l, size * REF);
  const m = probe.measureText('Hg');
  const out = { lines: r.lines, size, lh, asc: m.fontBoundingBoxAscent / REF, desc: m.fontBoundingBoxDescent / REF, h: r.lines.length * size * lh };
  if (memo.size > 800) memo.clear();
  memo.set(key, out);
  return out;
}

const filterOf = l => {
  const f = [];
  if (l.bri && l.bri !== 1) f.push(`brightness(${l.bri})`);
  if (l.con && l.con !== 1) f.push(`contrast(${l.con})`);
  if (l.sat != null && l.sat !== 1) f.push(`saturate(${l.sat})`);
  if (l.warm) f.push(`sepia(${l.warm})`);
  return f.join(' ') || 'none';
};

// Vị trí ảnh bên trong khung cắt (mm, so với tâm khung)
export function photoFit(l, d) {
  const turned = (l.turn || 0) % 2 === 1, ew = turned ? d.h : d.w, eh = turned ? d.w : d.h;
  const s = Math.max(l.w / ew, l.h / eh) * (l.zoom || 1), iw = ew * s, ih = eh * s;
  return { iw, ih, s, turned, dx: (l.px || 0) * (iw - l.w) / 2, dy: (l.py || 0) * (ih - l.h) / 2, sx: (iw - l.w) / 2, sy: (ih - l.h) / 2 };
}

const outlined = new Map();
function silhouette(img, w, h, r, color, key) {
  if (key && outlined.has(key)) return outlined.get(key);
  const p = Math.ceil(r) + 1, c = new OffscreenCanvas(Math.ceil(w) + 2 * p, Math.ceil(h) + 2 * p), g = c.getContext('2d');
  const n = Math.max(20, Math.min(64, Math.ceil(r * 3)));
  for (let i = 0; i < n; i++) g.drawImage(img, p + r * Math.cos(i / n * 2 * Math.PI), p + r * Math.sin(i / n * 2 * Math.PI), w, h);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  const o = { c, p };
  if (key) { if (outlined.size > 40) outlined.clear(); outlined.set(key, o); }
  return o;
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); r ? g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)) : g.rect(x, y, w, h); }

export function drawLayer(g, l, k, o = {}) {
  if (l.hidden && !o.force) return;
  const get = o.get || preview, w = l.w * k, h = l.h * k;
  g.save();
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.globalAlpha = l.op ?? 1;
  g.translate(l.x * k, l.y * k);
  if (l.rot) g.rotate(l.rot * Math.PI / 180);
  if (l.type !== 'text' && (l.flipX || l.flipY)) g.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);

  if (l.type === 'rect') {
    const lw = (l.stroke || 0) * k;
    if (l.fill) { roundRect(g, -w / 2, -h / 2, w, h, (l.r || 0) * k); g.fillStyle = l.fill; g.fill(); }
    if (lw) { roundRect(g, -w / 2 + lw / 2, -h / 2 + lw / 2, w - lw, h - lw, (l.r || 0) * k); g.lineWidth = lw; g.strokeStyle = l.color; g.stroke(); }
  } else if (l.type === 'zigzag') {
    const n = Math.max(3, Math.round(l.w / 10)), a = h / 2 - l.stroke * k / 2;
    g.beginPath();
    for (let i = -1; i <= n * 2 + 1; i++) g.lineTo(-w / 2 + i * w / (n * 2), i % 2 ? a : -a);
    g.lineWidth = l.stroke * k; g.lineJoin = 'miter'; g.strokeStyle = l.color; g.stroke();
  } else if (l.type === 'photo') {
    const d = l.src && dims(l.src), img = d && get(l.src);
    if (!o.whole) { roundRect(g, -w / 2, -h / 2, w, h, (l.r || 0) * k); g.clip(); }
    if (img) {
      const f = photoFit(l, d);
      g.filter = filterOf(l);
      g.translate(f.dx * k, f.dy * k);
      g.rotate((l.turn || 0) * Math.PI / 2);
      const dw = d.w * f.s * k, dh = d.h * f.s * k;
      g.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    } else if (o.edit) {
      g.fillStyle = '#e4e1dc'; g.fillRect(-w / 2, -h / 2, w, h);
      if (!l.src) {
        g.fillStyle = '#6b6460'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `600 ${Math.min(4.4 * k, w / 9)}px "Be Vietnam Pro", sans-serif`; g.fillText('Thả ảnh vào khung', 0, 0);
      }
    }
  } else if (l.type === 'image') {
    const img = get(l.src);
    if (img) {
      if (l.outline) {
        const s = silhouette(img, w, h, l.outline * k, l.outlineColor || '#ffffff', o.get ? '' : [l.src, w | 0, h | 0, l.outline, l.outlineColor, k.toFixed(2)].join());
        if (l.shadow) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 1.6 * k; g.shadowOffsetY = .6 * k; }
        g.drawImage(s.c, -w / 2 - s.p, -h / 2 - s.p); g.shadowColor = 'transparent';
      } else if (l.shadow) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 1.6 * k; g.shadowOffsetY = .6 * k; }
      g.filter = filterOf(l);
      g.drawImage(img, -w / 2, -h / 2, w, h);
    }
  } else if (l.type === 'text') {
    const empty = !String(l.text || '').trim();
    if (!empty || (o.edit && l.hint)) {
      const t = layoutText(empty ? { ...l, text: l.hint } : l);
      if (empty) g.globalAlpha = .38;
      g.font = fontCss(l, t.size * k); g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
      g.textAlign = l.align || 'left';
      const x = l.align === 'center' ? 0 : l.align === 'right' ? w / 2 : -w / 2;
      const top = l.va === 'middle' ? -t.h / 2 : -l.h / 2, step = t.size * t.lh, b = (step - t.asc - t.desc) / 2 + t.asc;
      const lines = (fn) => t.lines.forEach((s, i) => fn(s, x, (top + i * step + b) * k));
      if (l.outline) {
        if (l.shadow) { g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 1.2 * k; g.shadowOffsetY = .4 * k; }
        g.lineWidth = l.outline * 2 * k; g.strokeStyle = l.outlineColor || '#ffffff'; lines((s, a, y) => g.strokeText(s, a, y)); g.shadowColor = 'transparent';
      } else if (l.shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 1.2 * k; g.shadowOffsetY = .3 * k; }
      g.fillStyle = l.color || '#111111'; lines((s, a, y) => g.fillText(s, a, y));
    }
  }
  g.restore();
}

export function drawPage(g, page, k, o = {}) {
  g.save();
  g.fillStyle = page.bg || '#ffffff'; g.fillRect(0, 0, Math.ceil(page.w * k), Math.ceil(page.h * k));
  for (const l of page.layers) if (l !== o.skip) drawLayer(g, l, k, o);
  g.restore();
}
