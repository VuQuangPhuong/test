// Tự dàn trang: chia ảnh thành trang, đặt khung, chữ và sticker theo các mẫu.
import { dims, meta, uid, loadPreview } from './store.js';
import { THEMES, themeOf, catalog } from './stickers.js';
import { drawPage } from './render.js';

export const SIZES = [
  ['10.1x15.1', '10 × 15 cm, chừa mép cắt (10,1 × 15,1)'], ['10x15', '10 × 15 cm đúng khổ'], ['6x9', '6 × 9 cm, bỏ ví'], ['9x12', '9 × 12 cm'],
  ['13x18', '13 × 18 cm'], ['15x21', '15 × 21 cm'], ['20x30', '20 × 30 cm']
];
export const TEMPLATES = [
  { id: 'band', name: 'Dải chữ dưới', n: 1 }, { id: 'full', name: 'Tràn viền', n: 1 }, { id: 'white', name: 'Viền trắng', n: 1 }, { id: 'turn', name: 'Ảnh ngang xoay dọc', n: 1 },
  { id: 'stack', name: 'Hai ảnh chồng', n: 2 }, { id: 'zigzag', name: 'Hai ảnh zigzag', n: 2 }, { id: 'letter', name: 'Thư tay, một ảnh', n: 1 }, { id: 'letter2', name: 'Thư tay, hai ảnh', n: 2 },
  { id: 'trio', name: 'Ba ảnh', n: 3 }, { id: 'grid', name: 'Bốn ảnh', n: 4 }
];
export const slots = id => TEMPLATES.find(t => t.id === id)?.n || 1;

const box = (type, x, y, w, h, more) => ({ id: uid(), type, x: x + w / 2, y: y + h / 2, w, h, auto: true, ...more });
export const photo = (src, x, y, w, h, more) => box('photo', x, y, w, h, { name: 'Ảnh', src: src || null, zoom: 1, px: 0, py: headroom(src, w, h, more?.turn), turn: 0, ...more });
// Ảnh dọc bị cắt trên dưới thì giữ phần trên nhiều hơn để không mất đầu người.
function headroom(src, w, h, turn) {
  const d = src && dims(src); if (!d || turn) return 0;
  return d.h / d.w > h / w ? .35 : 0;
}
export const isLand = id => { const d = dims(id); return d && d.w > d.h * 1.05; };

export function fmtDate(iso, f) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-'), s = f === 'dot' ? '.' : f === 'slash' ? '/' : '-';
  return [d, m, y].join(s);
}

function stickerAt(id, cx, cy, size) {
  const s = catalog.get(id); if (!s) return null;
  const q = size / Math.max(s.w, s.h);
  return { id: uid(), type: 'image', name: s.name, src: 's:' + id, x: cx, y: cy, w: s.w * q, h: s.h * q, auto: true };
}

// c: {photos, size, land, date, text, theme, border, font, stickers}
export function build(tpl, c) {
  const [a, b] = c.size.split('x').map(v => v * 10);
  const land = !!c.land, W = land ? b : a, H = land ? a : b, u = Math.min(W, H) / 101, P = c.photos, L = [], push = (...x) => L.push(...x.filter(Boolean));
  const font = c.font || 'Charm', m = 2.6 * u;
  const T = (role, text, x, y, w, h, size, more) => box('text', x, y, w, h, { name: role === 'date' ? 'Ngày' : 'Lời ghi', role, text: text || '', hint: role === 'date' ? 'Ngày chụp' : 'Ghi lời kỷ niệm ở đây', font, size: size * u, color: '#111111', align: 'left', lh: 1.16, fit: true, ...more });
  const ids = c.stickers || THEMES[c.theme]?.s || [];
  const st = (i, x, y, s) => ids[i] && stickerAt(ids[i], x, y, s * u);
  const band = (y, h) => {
    push(box('rect', 0, y, W, h, { name: 'Dải nền chữ', fill: '#ffffff', locked: true }));
    const row = Math.min(5.3 * u, h / 3), s = row * .98;
    push(T('date', c.date, m, y + .4 * u, 34 * u, row, s / u / 1.02), T('caption', c.text, m, y + .4 * u + row, W - 2 * m, h - row - .9 * u, s / u / 1.02));
    let x = W - m;
    for (const i of [0, 1, 2]) { const q = st(i, 0, y + .5 * u + row / 2, 7); if (q) { const f = Math.min(1, (row + 1.2 * u) / q.h); q.w *= f; q.h *= f; q.x = x - q.w / 2; x -= q.w + 1.6 * u; push(q); } }
  };
  const overlay = { color: '#ffffff', outline: .28 * u, outlineColor: '#111111', autoInk: true };

  if (tpl === 'band' || tpl === 'turn') {
    const h = land ? H - 15.4 * u : Math.min(W * 4 / 3, H - 15.4 * u);
    push(photo(P[0], 0, 0, W, h, tpl === 'turn' ? { turn: isLand(P[0]) || !P[0] ? 1 : 0 } : {})); band(h, H - h);
  } else if (tpl === 'full') {
    push(photo(P[0], 0, 0, W, H), T('date', c.date, m, 2 * u, 50 * u, 6.6 * u, 5.6, overlay), T('caption', c.text, m, 8.6 * u, W - 26 * u, 13 * u, 5.6, overlay));
    push(st(0, W - 12 * u, 11 * u, 17), st(1, W - 11 * u, H - 11 * u, 14));
  } else if (tpl === 'white') {
    const e = 5 * u, f = 21 * u;
    push(photo(P[0], e, e, W - 2 * e, H - e - f), T('caption', c.text, e, H - f + 2 * u, W - 2 * e, 11 * u, 5.4, { align: 'center', va: 'middle' }), T('date', c.date, W / 2 - 25 * u, H - 7.4 * u, 50 * u, 5 * u, 4.2, { align: 'center', color: '#6d5a52' }));
    push(st(0, e + 7 * u, H - f + 1 * u, 13), st(1, W - e - 7 * u, H - f + 1 * u, 13));
  } else if (tpl === 'stack') {
    if (land) push(photo(P[0], 0, 0, W / 2, H), photo(P[1], W / 2, 0, W / 2, H)); else push(photo(P[0], 0, 0, W, H / 2), photo(P[1], 0, H / 2, W, H / 2));
    const y = land ? 2 * u : H / 2 + 1.6 * u;
    push(T('date', c.date, m, y, 50 * u, 6.4 * u, 5.4, overlay), T('caption', c.text, m, y + 6.2 * u, W * (land ? .46 : .7), 12 * u, 5.4, overlay));
    push(st(0, W - 11 * u, y + 9 * u, 15), st(1, W - 11 * u, H - 9 * u, 13));
  } else if (tpl === 'zigzag') {
    const f = 24 * u, h = (H - f) / 2;
    push(photo(P[0], 0, 0, W, h), photo(P[1], 0, h, W, h), box('zigzag', 0, h - 4 * u, W, 8 * u, { name: 'Đường zigzag', color: '#ffffff', stroke: 2 * u }));
    push(box('rect', 0, H - f, W, f, { name: 'Dải nền chữ', fill: '#ffffff', locked: true }), T('date', c.date, m, H - f + 1 * u, 40 * u, 6 * u, 5.3), T('caption', c.text, m, H - f + 7 * u, W * .66, 15 * u, 5.3));
    push(st(0, W - 11 * u, H - 11 * u, 18), st(1, W - 28 * u, H - f + 6 * u, 9));
  } else if (tpl === 'letter' || tpl === 'letter2') {
    const pw = W * (land ? .56 : .6), x = pw + 2.4 * u, w = W - pw - 4.6 * u;
    if (tpl === 'letter') push(photo(P[0], 0, 0, pw, H)); else push(photo(P[0], 0, 0, pw, H / 2), photo(P[1], 0, H / 2, pw, H / 2));
    push(box('rect', pw, 0, W - pw, H, { name: 'Nền thư', fill: '#ffffff', locked: true }));
    push(T('caption', c.text, x, 3 * u, w, H * .62, 4.7, { lh: 1.26, hint: 'Viết thư ở đây. Chữ tự thu nhỏ cho vừa khung.' }), T('date', c.date, x, H - 8.5 * u, w, 6 * u, 4.9, { align: 'center' }));
    push(st(0, pw + (W - pw) / 2, H * .77, 26), st(1, pw + (W - pw) * .28, H * .895, 10), st(2, pw + (W - pw) * .74, H * .895, 10));
  } else if (tpl === 'trio') {
    const f = 15.4 * u, g = 1.2 * u, h1 = (H - f) * .6;
    push(photo(P[0], 0, 0, W, h1), photo(P[1], 0, h1 + g, (W - g) / 2, H - f - h1 - g), photo(P[2], (W + g) / 2, h1 + g, (W - g) / 2, H - f - h1 - g)); band(H - f, f);
  } else if (tpl === 'grid') {
    const f = 15.4 * u, g = 1.2 * u, w = (W - g) / 2, h = (H - f - g) / 2;
    [0, 1, 2, 3].forEach(i => push(photo(P[i], (i % 2) * (w + g), (i >> 1) * (h + g), w, h))); band(H - f, f);
  }
  if (c.border) push(box('rect', 0, 0, W, H, { name: 'Viền đen', color: '#000000', stroke: .5 * u, locked: true }));
  return { id: uid(), w: W, h: H, bg: '#ffffff', tpl, size: c.size, theme: c.theme, date: c.dateIso || '', layers: L };
}

export const pagePhotos = p => p.layers.filter(l => l.type === 'photo' && l.src).map(l => l.src);
export const roleText = (p, role) => p.layers.find(l => l.role === role)?.text || '';

function conf(photos, s, over = {}) {
  const iso = over.dateIso ?? photos.map(i => meta.get(i)?.date).find(Boolean) ?? '';
  return { photos, size: s.size, border: s.border, font: s.font, theme: s.theme === 'auto' ? themeOf(iso) : s.theme, date: fmtDate(iso, s.dateFmt), dateIso: iso, text: '', ...over };
}

export function arrange(ids, s) {
  const pages = [];
  if (s.tpl !== 'auto') {
    const n = slots(s.tpl);
    for (let i = 0; i < ids.length; i += n) {
      const g = ids.slice(i, i + n);
      pages.push(build(s.tpl, conf(g, s, { land: ['band', 'full', 'white'].includes(s.tpl) && isLand(g[0]) })));
    }
    return pages;
  }
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!isLand(id)) pages.push(build('band', conf([id], s)));
    else if (s.land === 'pair' && isLand(ids[i + 1])) pages.push(build('stack', conf([id, ids[++i]], s)));
    else if (s.land === 'turn') pages.push(build('turn', conf([id], s)));
    else pages.push(build('full', conf([id], s, { land: true })));
  }
  return pages;
}

// Đổi mẫu cho trang có sẵn: giữ ảnh, lời ghi, ngày và mọi layer người dùng tự thêm.
const KEEP = ['zoom', 'px', 'py', 'bri', 'con', 'sat', 'warm', 'flipX', 'flipY'], STYLE = ['font', 'bold', 'italic', 'color', 'outline', 'outlineColor', 'shadow'];
export function retemplate(page, tpl, s) {
  const src = pagePhotos(page), n = slots(tpl), own = page.layers.filter(l => !l.auto).map(l => ({ ...l })), was = r => page.layers.find(l => l.role === r);
  const mk = (g, first) => {
    const c = conf(g, s, { text: first ? roleText(page, 'caption') : '', land: ['band', 'full', 'white'].includes(tpl) && isLand(g[0]) });
    const iso = page.date || c.dateIso, old = was('date');
    if (first) {
      c.dateIso = iso; c.date = fmtDate(iso, s.dateFmt);
      if (old && !['dash', 'dot', 'slash'].some(f => fmtDate(iso, f) === old.text)) c.date = old.text;
      if (page.pick) c.theme = page.pick;
      if (page.stickers) c.stickers = page.stickers;
    }
    const p = build(tpl, c);
    for (const l of p.layers) {
      if (l.type === 'photo') { const o = page.layers.find(q => q.type === 'photo' && q.src && q.src === l.src); if (o?.touched) { l.touched = true; for (const k of KEEP) if (o[k] != null) l[k] = o[k]; } }
      const o = first && l.role && was(l.role);
      if (o?.styled) { l.styled = true; delete l.autoInk; for (const k of STYLE) l[k] = o[k]; }
    }
    return p;
  };
  const first = mk(src.slice(0, n), true);
  own.forEach(l => { l.x *= first.w / page.w; l.y *= first.h / page.h; });
  first.layers.push(...own); first.id = page.id; first.stickers = page.stickers; first.pick = page.pick;
  const rest = [];
  for (let i = n; i < src.length; i += n) rest.push(mk(src.slice(i, i + n), false));
  return [first, ...rest];
}

// Chữ đè lên ảnh: chọn trắng hay đen theo độ sáng vùng phía sau.
export async function tuneInk(page) {
  const list = page.layers.filter(l => l.autoInk); if (!list.length) return;
  await Promise.all(pagePhotos(page).map(i => loadPreview(i).catch(() => {})));
  const k = 2, c = new OffscreenCanvas(Math.ceil(page.w * k), Math.ceil(page.h * k)), g = c.getContext('2d', { willReadFrequently: true });
  drawPage(g, { ...page, layers: page.layers.filter(l => l.type === 'photo' || l.type === 'rect') }, k);
  for (const l of list) {
    const x = Math.max(0, (l.x - l.w / 2) * k | 0), y = Math.max(0, (l.y - l.h / 2) * k | 0);
    const d = g.getImageData(x, y, Math.max(1, l.w * k | 0), Math.max(1, l.h * k | 0)).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
    const light = s / (d.length / 4) > 165;
    l.color = light ? '#111111' : '#ffffff'; l.outlineColor = light ? '#ffffff' : '#111111';
  }
}

// Cân sáng nhẹ dựa trên biểu đồ độ sáng của ảnh.
export async function autoLight(l) {
  const img = await loadPreview(l.src), c = new OffscreenCanvas(96, 96), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 96, 96);
  const d = g.getImageData(0, 0, 96, 96).data, v = [];
  for (let i = 0; i < d.length; i += 4) v.push((d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255);
  v.sort((a, b) => a - b);
  const mean = v.reduce((a, b) => a + b) / v.length, spread = v[v.length * .97 | 0] - v[v.length * .03 | 0], cl = (x, a, b) => Math.round(Math.min(b, Math.max(a, x)) * 100) / 100;
  l.bri = cl(.48 / mean, .94, 1.22); l.con = cl(.86 / spread, 1, 1.12); l.sat = 1.05;
}
