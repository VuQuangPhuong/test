// Kho ảnh gốc: giữ nguyên file người dùng đưa vào trong IndexedDB, chỉ tạo bản xem nhẹ để sửa cho mượt.
import { catalog } from './stickers.js';

const mem = { blobs: new Map(), kv: new Map() };
let db = null;
export const meta = new Map();            // id -> {id, kind, name, w, h, date, orig}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function open() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('xuong-anh', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('blobs', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    await new Promise((ok, no) => {
      const c = db.transaction('blobs').objectStore('blobs').openCursor();
      c.onsuccess = () => { const q = c.result; if (!q) return ok(); const { blob, ...m } = q.value; meta.set(m.id, m); q.continue(); };
      c.onerror = () => no(c.error);
    });
    navigator.storage?.persist?.().catch(() => {});
  } catch { db = null; }
  return !!db;
}
const tx = (store, mode, fn) => new Promise((ok, no) => {
  const t = db.transaction(store, mode), r = fn(t.objectStore(store));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
});
export async function putBlob(rec) {
  rec.id ||= uid();
  const { blob, ...m } = rec;
  meta.set(rec.id, m);
  if (db) try { await tx('blobs', 'readwrite', s => s.put(rec)); return rec.id; } catch { /* hết chỗ lưu: giữ trong bộ nhớ */ }
  mem.blobs.set(rec.id, rec);
  return rec.id;
}
export async function getBlob(id) {
  if (mem.blobs.has(id)) return mem.blobs.get(id).blob;
  return db ? (await tx('blobs', 'readonly', s => s.get(id)))?.blob : null;
}
export async function delBlob(id) { meta.delete(id); mem.blobs.delete(id); prev.delete(id); if (db) await tx('blobs', 'readwrite', s => s.delete(id)); }
export async function setKV(k, v) { if (db) await tx('kv', 'readwrite', s => s.put(v, k)); else mem.kv.set(k, v); }
export async function getKV(k) { return db ? tx('kv', 'readonly', s => s.get(k)) : mem.kv.get(k); }

// Ảnh xem nhanh
const PREVIEW = 1500, KEEP = 18;
const prev = new Map(), loading = new Map();
let onload = () => {};
export const onImage = fn => { onload = fn; };

export const svgImage = (svg) => new Promise((ok, no) => {
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), i = new Image();
  i.onload = () => ok(i); i.onerror = () => no(new Error('SVG lỗi')); i.src = u;
});
export function dims(id) {
  if (id?.startsWith('s:')) { const s = catalog.get(id.slice(2)); return s ? { w: s.w, h: s.h } : null; }
  const m = meta.get(id); return m ? { w: m.w, h: m.h } : null;
}
async function decode(id, max) {
  if (id.startsWith('s:')) { const s = catalog.get(id.slice(2)); return s ? svgImage(s.svg) : null; }
  const b = await getBlob(id); if (!b) return null;
  const m = meta.get(id);
  if (b.type === 'image/svg+xml') return svgImage(await b.text());
  const s = max ? Math.min(1, max / Math.max(m.w, m.h)) : 1;
  return s < 1 ? createImageBitmap(b, { resizeWidth: Math.round(m.w * s), resizeHeight: Math.round(m.h * s), resizeQuality: 'high' }) : createImageBitmap(b);
}
export function preview(id) {
  if (!id) return null;
  if (prev.has(id)) { const v = prev.get(id); if (!id.startsWith('s:')) { prev.delete(id); prev.set(id, v); } return v; }
  if (!loading.has(id)) loadPreview(id).catch(() => {});
  return null;
}
export function loadPreview(id) {
  if (prev.has(id)) return Promise.resolve(prev.get(id));
  if (loading.has(id)) return loading.get(id);
  const p = decode(id, PREVIEW).then(img => {
    if (!img) throw new Error('Không tìm thấy ảnh');
    prev.set(id, img); setTimeout(() => onload(id));
    const old = [...prev.keys()].filter(k => !k.startsWith('s:'));
    for (const k of old.slice(0, Math.max(0, old.length - KEEP))) prev.delete(k);
    return img;
  }).finally(() => loading.delete(id));
  loading.set(id, p);
  return p;
}
export const loadFull = id => decode(id, 0);

// Nhận file ảnh: đo kích thước, tìm ngày chụp, đổi HEIC sang JPEG.
function dateFrom(text, name) {
  const found = [...text.matchAll(/((?:19|20)\d\d):(0[1-9]|1[0-2]):([0-2]\d|3[01]) [0-2]\d:[0-5]\d:[0-5]\d/g)].map(m => `${m[1]}-${m[2]}-${m[3]}`).sort();
  if (found.length) return found[0];
  const m = name.match(/(?:^|\D)(20[0-3]\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:\D|$)/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
let heif;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Không tải được ' + src)); document.head.append(s); });
export const lib = (() => { const done = {}; return src => done[src] ||= script(src); })();
async function heic(file) {
  if (!heif) { await lib('vendor/libheif.js'); heif = await window.libheif(); }
  const img = new heif.HeifDecoder().decode(await file.arrayBuffer())[0];
  if (!img) throw new Error('File HEIC không đọc được');
  const w = img.get_width(), h = img.get_height(), c = new OffscreenCanvas(w, h), g = c.getContext('2d'), d = g.createImageData(w, h);
  await new Promise((ok, no) => img.display(d, r => r ? ok() : no(new Error('File HEIC không giải mã được'))));
  g.putImageData(d, 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: 1 });
}
export async function makeThumb(blob, w, h) {
  const s = Math.min(1, 160 / Math.max(w, h)), c = new OffscreenCanvas(Math.max(1, w * s | 0), Math.max(1, h * s | 0));
  const img = blob.type === 'image/svg+xml' ? await svgImage(await blob.text()) : await createImageBitmap(blob);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/png' });
}
export async function setKind(id, kind) { const b = await getBlob(id); if (b) await putBlob({ ...meta.get(id), kind, blob: b }); }
export async function importFile(file, kind) {
  let blob = file, name = file.name || 'Ảnh dán';
  const isHeic = /\.(heic|heif)$/i.test(name) || /hei[cf]/.test(file.type);        // HEIC hay để ngày chụp ở cuối file
  const date = dateFrom(await (isHeic ? file : file.slice(0, 400000)).text(), name);
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(name);
  if (isHeic) blob = await heic(file);
  let w, h;
  if (isSvg) {
    const i = await svgImage(await file.text()); w = i.naturalWidth || 512; h = i.naturalHeight || 512;
    blob = new Blob([await file.text()], { type: 'image/svg+xml' });
  } else {
    const b = await createImageBitmap(blob).catch(() => { throw new Error(`Không đọc được ảnh “${name}”`); });
    w = b.width; h = b.height; b.close();
  }
  const rec = { kind, name: name.replace(/\.[^.]+$/, ''), blob: new Blob([blob], { type: blob.type }), w, h, date };
  if (kind === 'lib') rec.thumb = await makeThumb(rec.blob, w, h);
  return putBlob(rec);
}
