// Xuất file in: JPG/PNG có ghi DPI, PSD nhiều layer, ZIP nhiều trang, và file dự án.
import { drawPage, drawLayer, layoutText, photoFit, ensureFonts, FONTS } from './render.js';
import { loadFull, dims, lib, getBlob, meta, putBlob } from './store.js';

async function sources(page) {
  const m = new Map();
  for (const l of page.layers) if (l.src && !l.hidden && !m.has(l.src)) m.set(l.src, await loadFull(l.src));
  return { get: id => m.get(id), close: () => m.forEach(i => i?.close?.()) };
}
export const pxSize = (p, dpi) => [Math.round(p.w / 25.4 * dpi), Math.round(p.h / 25.4 * dpi)];

const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export async function withDpi(blob, dpi) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (b[0] === 0xff) {                       // JFIF: byte 13 là đơn vị, 14-17 là mật độ
    if (b[2] === 0xff && b[3] === 0xe0) { b[13] = 1; b[14] = b[16] = dpi >> 8; b[15] = b[17] = dpi & 255; }
    return new Blob([b], { type: 'image/jpeg' });
  }
  const c = new Uint8Array(21), v = new DataView(c.buffer), ppm = Math.round(dpi / .0254);
  v.setUint32(0, 9); c.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); c[16] = 1; v.setUint32(17, crc(c.subarray(4, 17)));
  return new Blob([b.subarray(0, 33), c, b.subarray(33)], { type: 'image/png' });
}

export async function raster(page, dpi, type) {
  await ensureFonts(page);
  const [w, h] = pxSize(page, dpi), src = await sources(page), c = document.createElement('canvas');
  c.width = w; c.height = h;
  try { drawPage(c.getContext('2d'), page, w / page.w, src); } finally { src.close(); }
  const blob = await new Promise(ok => c.toBlob(ok, type, type === 'image/jpeg' ? 1 : undefined));
  c.width = 0;
  if (!blob) throw new Error('Trang quá lớn để xuất ở độ nét này');
  return withDpi(blob, dpi);
}

const hex = s => { const n = parseInt((s || '#111111').slice(1), 16); return { r: n >> 16, g: n >> 8 & 255, b: n & 255 }; };
export async function psd(page, dpi) {
  await lib('vendor/ag-psd.js'); await ensureFonts(page);
  const [W, H] = pxSize(page, dpi), k = W / page.w, src = await sources(page), kids = [];
  const paint = (l, opts) => {
    let bw = l.w, bh = l.h, cx = l.x, cy = l.y;
    if (opts.whole) { const f = photoFit(l, dims(l.src)); bw = f.iw; bh = f.ih; cx += f.dx; cy += f.dy; }
    const pad = l.type === 'text' ? l.size * .9 + (l.outline || 0) : (l.outline || 0) + (l.shadow ? 4 : 0) + .2, r = (l.rot || 0) * Math.PI / 180;
    const ww = Math.abs(bw * Math.cos(r)) + Math.abs(bh * Math.sin(r)) + 2 * pad, hh = Math.abs(bw * Math.sin(r)) + Math.abs(bh * Math.cos(r)) + 2 * pad;
    const left = Math.floor((cx - ww / 2) * k), top = Math.floor((cy - hh / 2) * k), c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(ww * k)); c.height = Math.max(1, Math.ceil(hh * k));
    const g = c.getContext('2d'); g.translate(-left, -top); drawLayer(g, { ...l, op: 1 }, k, { ...src, ...opts, force: true });
    return { canvas: c, left, top };
  };
  try {
    const bg = document.createElement('canvas'); bg.width = W; bg.height = H; const bgx = bg.getContext('2d'); bgx.fillStyle = page.bg || '#fff'; bgx.fillRect(0, 0, W, H);
    kids.push({ name: 'Nền', canvas: bg, left: 0, top: 0 });
    for (const l of page.layers) {
      if (l.type === 'text' && !String(l.text || '').trim()) continue;
      if (l.type === 'photo' && !l.src) continue;
      if (l.src && l.hidden) continue;
      const whole = l.type === 'photo' && !l.rot && !l.flipX && !l.flipY && !l.r;
      const o = { name: l.name || l.type, opacity: l.op ?? 1, hidden: !!l.hidden, ...paint(l, { whole }) };
      if (whole) {                           // giữ trọn ảnh, phần thừa nằm trong mặt nạ để còn dời được
        const m = document.createElement('canvas'); m.width = Math.round(l.w * k); m.height = Math.round(l.h * k);
        const g = m.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height);
        const x = Math.round((l.x - l.w / 2) * k), y = Math.round((l.y - l.h / 2) * k);
        o.mask = { left: x, top: y, right: x + m.width, bottom: y + m.height, defaultColor: 0, canvas: m };
      }
      kids.push(o);
      if (l.type === 'text') {
        const t = layoutText(l), px = t.size * k, r = (l.rot || 0) * Math.PI / 180, ax = l.align === 'center' ? 0 : l.align === 'right' ? l.w / 2 : -l.w / 2;
        const ay = (l.va === 'middle' ? -t.h / 2 : -l.h / 2) + (t.size * t.lh - t.asc - t.desc) / 2 + t.asc;
        const x = (l.x + ax * Math.cos(r) - ay * Math.sin(r)) * k, y = (l.y + ax * Math.sin(r) + ay * Math.cos(r)) * k;
        kids.push({
          name: 'Sửa chữ: ' + l.text.replace(/\s+/g, ' ').slice(0, 40), hidden: true, canvas: o.canvas, left: o.left, top: o.top,
          text: {
            text: t.lines.join('\n'), transform: [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), x, y],
            style: { font: { name: FONTS.find(f => f.name === l.font)?.ps || l.font.replace(/ /g, '') + (l.bold ? '-Bold' : '-Regular') }, fontSize: px, leading: px * t.lh, autoLeading: false, fillColor: hex(l.color) },
            paragraphStyle: { justification: l.align || 'left' }
          }
        });
      }
    }
    const flat = document.createElement('canvas'); flat.width = W; flat.height = H; drawPage(flat.getContext('2d'), page, k, src);
    const buf = window.agPsd.writePsd({
      width: W, height: H, canvas: flat, children: kids,
      imageResources: { resolutionInfo: { horizontalResolution: dpi, horizontalResolutionUnit: 'PPI', widthUnit: 'Centimeters', verticalResolution: dpi, verticalResolutionUnit: 'PPI', heightUnit: 'Centimeters' } }
    }, { generateThumbnail: true });
    return new Blob([buf], { type: 'image/vnd.adobe.photoshop' });
  } finally { src.close(); }
}

// Mở PSD có sẵn thành một trang, mỗi layer là một hình rời.
export async function readPsd(file) {
  await lib('vendor/ag-psd.js');
  const doc = window.agPsd.readPsd(await file.arrayBuffer(), { skipThumbnail: true });
  const dpi = doc.imageResources?.resolutionInfo?.horizontalResolution || 300, k = dpi / 25.4, layers = [];
  const walk = async (list, hidden, op) => {
    for (const n of list || []) {
      const hid = hidden || !!n.hidden, o = op * (n.opacity ?? 1);
      if (n.children) { await walk(n.children, hid, o); continue; }
      const c = n.canvas; if (!c || !c.width || !c.height) continue;
      if (n.mask?.canvas && !n.mask.disabled) {
        const g = c.getContext('2d'), m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
        const q = m.getContext('2d'); q.fillStyle = n.mask.defaultColor ? '#fff' : '#000'; q.fillRect(0, 0, m.width, m.height);
        q.drawImage(n.mask.canvas, n.mask.left - n.left, n.mask.top - n.top);
        const a = g.getImageData(0, 0, c.width, c.height), b = q.getImageData(0, 0, c.width, c.height).data;
        for (let i = 0; i < b.length; i += 4) a.data[i + 3] = a.data[i + 3] * b[i] / 255;
        g.putImageData(a, 0, 0);
      }
      const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
      const src = await putBlob({ kind: 'layer', name: n.name || 'Layer', blob, w: c.width, h: c.height });
      layers.push({ type: 'image', name: n.text?.text ? 'Chữ: ' + n.text.text.replace(/\s+/g, ' ').slice(0, 30) : n.name || 'Layer', src, x: (n.left + c.width / 2) / k, y: (n.top + c.height / 2) / k, w: c.width / k, h: c.height / k, op: o, hidden: hid });
    }
  };
  await walk(doc.children, false, 1);
  if (!layers.length) throw new Error('PSD này không có layer đọc được');
  return { w: doc.width / k, h: doc.height / k, bg: '#ffffff', layers };
}

export async function zip(files, tick) {
  await lib('vendor/jszip.min.js');
  const z = new window.JSZip(); files.forEach(f => z.file(f.name, f.blob));
  return z.generateAsync({ type: 'blob', compression: 'STORE' }, m => tick?.(m.percent / 100));
}
const usedIds = doc => new Set(doc.pages.flatMap(p => p.layers.map(l => l.src)).filter(s => s && !s.startsWith('s:')));
export async function saveProject(doc) {
  const files = [], list = [], ids = usedIds(doc);
  for (const id of [...ids]) { const o = meta.get(id)?.orig; if (o) ids.add(o); }
  for (const id of ids) { const b = await getBlob(id); if (b) { list.push({ ...meta.get(id), type: b.type }); files.push({ name: 'anh/' + id, blob: b }); } }
  files.push({ name: 'du-an.json', blob: new Blob([JSON.stringify({ app: 'xuong-anh', v: 1, doc, list })]) });
  return zip(files);
}
export async function openProject(file) {
  await lib('vendor/jszip.min.js');
  const z = await window.JSZip.loadAsync(file), j = z.file('du-an.json');
  if (!j) throw new Error('ZIP này không phải dự án của Xưởng Ảnh');
  const d = JSON.parse(await j.async('string'));
  for (const { type, ...m } of d.list) await putBlob({ ...m, blob: new Blob([await z.file('anh/' + m.id).async('arraybuffer')], { type }) });
  return d.doc;
}
