import { Unzip, UnzipInflate, Zip, ZipDeflate, ZipPassThrough, strFromU8, strToU8 } from 'fflate';
import type { Album, Base, BookPage, Photo, Variant } from '@/core/types';
import { PAGE_W } from "@/core/types";
import { fmtDate } from '@/core/dates';
import { sha256Hex } from '@/core/hash';
import { db, type Entities, ENTITY_NAMES, type EntityName } from './db';
import { fkey, mediaBlob } from './files';
import { albumPhotosNow, albumDates, useLib } from './lib';
import { createMany, patchMany } from './repo';
import { pagesOf } from './books';
import { canvasBlob, renderPage } from '@/ui/renderCanvas';
import { fileSafe } from '@/ui/kit';

export type Progress = (done: number, total: number, what?: string) => void;
/** ZIP thường giới hạn 4 GB, nên bản sao lưu lớn được chia phần. */
const PART = 1.8e9;

class ZipOut {
  private chunks: BlobPart[] = []; private z: Zip; private fin: Promise<void>;
  constructor() { let ok: () => void, no: (e: Error) => void; this.fin = new Promise((a, b) => { ok = a; no = b; }); this.z = new Zip((err, data, final) => { if (err) no(err); else { this.chunks.push(data as BlobPart); if (final) ok(); } }); }
  text(name: string, s: string) { const f = new ZipDeflate(name, { level: 6 }); this.z.add(f); f.push(strToU8(s), true); }
  async blob(name: string, b: Blob) { const f = new ZipPassThrough(name); this.z.add(f); const r = b.stream().getReader(); for (;;) { const { done, value } = await r.read(); if (done) { f.push(new Uint8Array(0), true); break; } f.push(value); } if (this.chunks.length > 64) this.chunks = [new Blob(this.chunks)]; }
  async end() { this.z.end(); await this.fin; return new Blob(this.chunks, { type: 'application/zip' }); }
}
const extOf = (p: Photo, name?: string) => name?.match(/\.[a-z0-9]{2,5}$/i)?.[0].toLowerCase() ?? ({ 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'image/heic': '.heic' }[p.mime] ?? '.jpg');
const nameOf = (p: Photo, i: number) => `${String(i + 1).padStart(4, '0')}_${p.takenAt ? p.takenAt.slice(0, 16).replace(/[-:]/g, '').replace('T', '-') : 'chua-ro-ngay'}`;
const getB = (id: string, v: Variant) => mediaBlob(id, v, useLib.getState().m.photos.get(id)?.variants);

export function journalText(a: Album): string {
  const s = useLib.getState(), out = [a.title, [a.place, albumDates(a)].filter(Boolean).join(' · '), a.participants ?? '', '', a.intro ?? '', '', a.journal ?? '', '', a.outro ?? ''];
  for (const p of albumPhotosNow(a.id)) if (p.caption) out.push(`${fmtDate(p.takenAt)}: ${p.caption}`);
  const evs = new Set(albumPhotosNow(a.id).map((p) => p.eventId).filter(Boolean));
  for (const e of s.events) if (evs.has(e.id) && e.note) out.push('', e.title, e.note);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
export async function albumZip(a: Album, original: boolean, on: Progress): Promise<Blob> {
  const z = new ZipOut(), ps = albumPhotosNow(a.id), root = fileSafe(a.title);
  z.text(`${root}/nhat-ky.txt`, journalText(a)); z.text(`${root}/album.json`, JSON.stringify({ album: a, photos: ps }, null, 2));
  for (const [i, p] of ps.entries()) { on(i, ps.length, p.caption); const meta = useLib.getState().m.photoMeta.get(p.id); const raw = await getB(p.id, original ? 'original' : p.kind === 'video' ? 'preview' : 'uhd'); const b = raw && !original ? await stripped(raw) : raw; // ảnh nhỏ không có bản xem riêng nên luôn mã hóa lại để bỏ GPS
    if (b) await z.blob(`${root}/anh/${nameOf(p, i)}${original ? extOf(p, meta?.fileName) : '.webp'}`, b); }
  on(ps.length, ps.length);
  return z.end();
}

/** Photobook PDF: trang 20×25 cm, 300 dpi; tùy chọn chừa 3 mm xén cho nhà in. */
export async function bookPdf(pages: BookPage[], o: { dpi: number; bleed: boolean; title: string }, on: Progress): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create(); doc.setTitle(o.title); doc.setCreator('VTP Memories'); doc.setLanguage('vi');
  const mm = 72 / 25.4, W = 200 * mm, H = 250 * mm, b = o.bleed ? 3 * mm : 0, scale = ((200 / 25.4) * o.dpi) / PAGE_W;
  for (const [i, p] of pages.entries()) {
    on(i, pages.length, `Trang ${i + 1}`);
    const im = await doc.embedJpg(await (await canvasBlob(await renderPage(p, scale, getB, 'uhd'))).arrayBuffer());
    const pg = doc.addPage([W + 2 * b, H + 2 * b]);
    // Phóng nhẹ để phần xén vẫn có hình, không lộ mép trắng.
    pg.drawImage(im, { x: 0, y: 0, width: W + 2 * b, height: H + 2 * b });
    if (b) { pg.setTrimBox(b, b, W, H); pg.setBleedBox(0, 0, W + 2 * b, H + 2 * b); }
    await new Promise((r) => setTimeout(r));
  }
  on(pages.length, pages.length);
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}

/** Album HTML xem không cần mạng, không cần ứng dụng: mở index.html bằng trình duyệt bất kỳ. */
export async function htmlZip(albums: Album[], on: Progress): Promise<Blob> {
  const z = new ZipOut(), total = albums.reduce((n, a) => n + albumPhotosNow(a.id).length + pagesOf(a).length, 0);
  let done = 0; const data: unknown[] = [], put = new Set<string>();
  for (const [k, a] of albums.entries()) {
    const ps = albumPhotosNow(a.id).filter((p) => p.kind === 'image'), book: string[] = [];
    for (const [i, p] of pagesOf(a).entries()) { on(done++, total, a.title); const f = `trang/${k + 1}-${String(i + 1).padStart(3, '0')}.jpg`; await z.blob(f, await canvasBlob(await renderPage(p, 1.6, getB, 'fhd'), 'image/jpeg', 0.88)); book.push(f); }
    for (const p of ps) { on(done++, total, a.title); if (put.has(p.id)) continue; const b = await getB(p.id, 'fhd'); if (b) { put.add(p.id); await z.blob(`anh/${p.id}.webp`, await stripped(b)); } }
    data.push({ t: a.title, s: [a.place, albumDates(a)].filter(Boolean).join(' · '), i: a.intro ?? '', j: a.journal ?? '', o: a.outro ?? '', book, p: ps.filter((p) => put.has(p.id)).map((p) => ({ f: `anh/${p.id}.webp`, w: p.w, h: p.h, d: p.takenAt ? fmtDate(p.takenAt) : '', c: p.caption ?? '' })) });
  }
  z.text('index.html', offlineHtml(data)); z.text('DOC-TRUOC.txt', 'Giải nén rồi mở index.html bằng trình duyệt. Bộ này chứa ảnh gia đình ở dạng không khóa: ai có file đều xem được, hãy cân nhắc trước khi gửi.\n');
  on(total, total);
  return z.end();
}
/** Mã hóa lại để chắc chắn không còn EXIF/GPS trong bản đem chia sẻ. */
async function stripped(b: Blob): Promise<Blob> { const im = await createImageBitmap(b), c = new OffscreenCanvas(im.width, im.height); c.getContext('2d')!.drawImage(im, 0, 0); im.close(); return c.convertToBlob({ type: 'image/webp', quality: 0.86 }); }
function offlineHtml(data: unknown[]) {
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Chuyện nhà mình</title><style>
*{box-sizing:border-box}body{margin:0;background:#FAF7F2;color:#3A2E27;font:17px/1.7 Georgia,serif}header,main{max-width:1100px;margin:auto;padding:28px 20px}h1{font-size:clamp(2.2rem,7vw,4.4rem);line-height:1.05;font-weight:500;font-style:italic;margin:.3em 0}h2{font-weight:500;font-size:2rem}a,button{color:inherit;font:inherit}button{background:#5A4438;color:#fff;border:0;border-radius:99px;padding:.6em 1.3em;cursor:pointer;margin:4px}.t{height:3px;background:repeating-linear-gradient(90deg,#D9A7A0 0 11px,transparent 11px 18px);width:160px}.k{display:flex;flex-wrap:wrap;gap:26px}.k button{all:unset;cursor:pointer;width:200px}.k img{width:100%;box-shadow:0 14px 30px -10px #0006}.g{display:flex;flex-wrap:wrap;gap:6px}.g img{height:210px;flex-grow:1;object-fit:cover;cursor:pointer}.b{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;padding:10px 0}.b img{height:min(76vh,125vw - 40px);scroll-snap-align:center;box-shadow:0 8px 24px -8px #0005}#v{position:fixed;inset:0;background:#000;display:none;z-index:9}#v img{width:100%;height:100%;object-fit:contain}#v p{position:absolute;bottom:0;left:0;right:0;text-align:center;color:#fff;text-shadow:0 1px 6px #000}.i{white-space:pre-line;max-width:42em}</style>
<header><div class="t"></div><h1>Chuyện nhà mình</h1><p>Mỗi bức ảnh là một câu chuyện. Mỗi câu chuyện là một phần của gia đình.</p></header><main id="m"></main><div id="v"><img alt=""><p></p></div><script>
const D=${JSON.stringify(data).replace(/</g, '\\u003c')},m=document.getElementById('m'),v=document.getElementById('v');let L=[],n=0,t=0;const E=s=>{const d=document.createElement('i');d.textContent=s;return d.innerHTML.replace(/"/g,'&quot;')};
function home(){m.innerHTML='<div class="k">'+D.map((a,i)=>'<button onclick="open_('+i+')"><img src="'+a.book[0]+'" alt=""><br>'+E(a.t)+'</button>').join('')+'</div>'}
function open_(i){const a=D[i];L=a.p;m.innerHTML='<button onclick="home()">Tất cả album</button><button onclick="show(0,1)">Trình chiếu</button><h2>'+E(a.t)+'</h2><p>'+E(a.s)+'</p><div class="b">'+a.book.map(f=>'<img loading="lazy" src="'+f+'" alt="">').join('')+'</div><p class="i">'+E(a.i)+'</p><div class="g">'+a.p.map((p,k)=>'<img loading="lazy" src="'+p.f+'" alt="'+E(p.c)+'" onclick="show('+k+')">').join('')+'</div><p class="i">'+E(a.j)+'</p><p class="i">'+E(a.o)+'</p>';scrollTo(0,0)}
function show(k,auto){n=(k+L.length)%L.length;v.style.display='block';v.children[0].src=L[n].f;v.children[1].textContent=[L[n].c,L[n].d].filter(Boolean).join(' · ');clearInterval(t);if(auto)t=setInterval(()=>show(n+1,1),5000)}
function hide(){v.style.display='none';clearInterval(t)}v.onclick=e=>e.clientX<innerWidth*.3?show(n-1):e.clientX>innerWidth*.7?show(n+1):hide();addEventListener('keydown',e=>{if(e.key=='Escape')hide();if(v.style.display=='block'){if(e.key=='ArrowRight')show(n+1);if(e.key=='ArrowLeft')show(n-1)}});home()</script></html>`;
}

/* ---------- Sao lưu & khôi phục ---------- */
interface Manifest { app: 'vtp-memories'; version: 1; at: string; parts: number; counts: Record<string, number>; data: { [K in EntityName]?: Entities[K][] } }
export async function exportJson(): Promise<Blob> {
  const data: Record<string, unknown[]> = {}; for (const t of ENTITY_NAMES) data[t] = await db.table(t).toArray();
  return new Blob([JSON.stringify({ app: 'vtp-memories', version: 1, at: new Date().toISOString(), parts: 1, counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])), data }, null, 1)], { type: 'application/json' });
}
/** Trả về từng phần; gọi `save` ngay khi xong mỗi phần để không giữ cả thư viện trong bộ nhớ. */
export async function backupAll(save: (b: Blob, name: string) => Promise<void>, on: Progress): Promise<{ parts: number; missing: number }> {
  const json = await (await exportJson()).text(), photos = (await db.photos.toArray()), stamp = new Date().toISOString().slice(0, 10);
  let z = new ZipOut(), size = 0, part = 1, missing = 0;
  z.text('du-lieu.json', json);
  for (const [i, p] of photos.entries()) {
    on(i, photos.length);
    const b = (await db.files.get(fkey(p.id, 'original')))?.blob ?? (await mediaBlob(p.id, 'original', p.variants).catch(() => null));
    if (!b) { missing++; continue; }
    if (size && size + b.size > PART) { await save(await z.end(), `VTP-Memories-${stamp}-phan-${part}.vtpbackup.zip`); part++; z = new ZipOut(); size = 0; }
    await z.blob(`goc/${p.id}`, b); size += b.size;
  }
  await save(await z.end(), `VTP-Memories-${stamp}${part > 1 ? `-phan-${part}` : ''}.vtpbackup.zip`);
  on(photos.length, photos.length);
  return { parts: part, missing };
}
async function readZip(f: File, each: (name: string, b: Uint8Array[]) => Promise<void>) {
  const u = new Unzip(); u.register(UnzipInflate);
  const jobs: Promise<void>[] = [];
  u.onfile = (file) => { const chunks: Uint8Array[] = []; file.ondata = (err, d, fin) => { if (err) throw err; chunks.push(d.slice()); if (fin) jobs.push(each(file.name, chunks)); }; file.start(); };
  const r = f.stream().getReader();
  for (;;) { const { done, value } = await r.read(); u.push(done ? new Uint8Array(0) : value, done); if (jobs.length > 6) await Promise.all(jobs.splice(0)); if (done) break; }
  await Promise.all(jobs);
}
export async function restoreBackup(files: File[], on: Progress): Promise<{ rows: number; files: number; bad: number }> {
  const { processAny } = await import('./importer');
  let man: Manifest | null = null, nf = 0, bad = 0;
  const originals = new Map<string, Blob>();
  for (const f of files) {
    if (f.name.endsWith('.json')) { man = JSON.parse(await f.text()) as Manifest; continue; }
    await readZip(f, async (name, c) => {
      const b = new Blob(c as BlobPart[]);
      if (name === 'du-lieu.json') man = JSON.parse(strFromU8(new Uint8Array(await b.arrayBuffer()))) as Manifest;
      else if (name.startsWith('goc/')) originals.set(name.slice(4), b);
    });
  }
  if (man?.app !== 'vtp-memories') throw new Error('Đây không phải bản sao lưu của VTP Memories, hoặc thiếu phần 1.');
  let rows = 0;
  for (const t of ENTITY_NAMES) {
    const inc = (man.data[t] ?? []) as Base[], have = new Map(((await db.table(t).bulkGet(inc.map((r) => r.id))) as (Base | undefined)[]).filter(Boolean).map((r) => [r!.id, r!]));
    const add = inc.filter((r) => !have.has(r.id)).map((r) => { const x = { ...r }; delete x.rev; return x; });
    // Dòng đang có trên máy mới hơn thì giữ nguyên, chỉ lấy lại dòng cũ hơn bản sao lưu hoặc đã bị xóa.
    const upd = inc.filter((r) => { const h = have.get(r.id); return h && (h.updatedAt < r.updatedAt || (h.deletedAt && !r.deletedAt)); });
    if (add.length) await createMany(t, add as never);
    if (upd.length) await patchMany(t, upd.map((r) => { const x = { ...r } as Record<string, unknown>; for (const k of ['id', 'rev', 'createdAt', 'updatedAt']) delete x[k]; return [r.id, x]; }) as never);
    rows += add.length + upd.length;
  }
  const { cloudOn, kick } = await import('./cloudState');
  let i = 0;
  for (const [id, b] of originals) {
    on(i++, originals.size);
    const p = await db.photos.get(id);
    if (!p || (await db.files.get(fkey(id, 'original')))) continue;
    try {
      const meta = await db.photoMeta.get(id), blob = new File([b], meta?.fileName || 'anh', { type: p.mime, lastModified: meta?.fileMtime });
      if ((await sha256Hex(await blob.arrayBuffer())) !== p.sha256) { bad++; continue; }
      const out: [Variant, Blob | null][] = [['original', blob]];
      // Bản gốc luôn được giữ, kể cả khi trình duyệt này không tạo được bản xem.
      const r = await processAny(blob).catch(() => null);
      if (r) out.push(['thumb', r.thumb], ['preview', r.preview], ['fhd', r.fhd], ['uhd', r.uhd]);
      for (const [variant, x] of out) if (x) { await db.files.put({ key: fkey(id, variant), photoId: id, variant, blob: x, bytes: x.size, pinned: 0, at: Date.now() }); if (cloudOn()) await db.uploads.put({ key: fkey(id, variant), photoId: id, variant, status: 'waiting', bytes: x.size, sent: 0, attempts: 0, at: Date.now() }); }
      nf++;
    } catch { bad++; }
  }
  kick(); on(originals.size, originals.size);
  return { rows, files: nf, bad };
}


/** Tải album về máy để xem khi không có mạng. */
export async function pinAlbum(id: string, on: Progress): Promise<number> {
  const ps = albumPhotosNow(id); let bytes = 0;
  for (const [i, p] of ps.entries()) {
    on(i, ps.length);
    for (const v of ['thumb', 'preview', 'fhd'] as Variant[]) {
      if (!p.variants.includes(v)) continue;
      const f = await db.files.get(fkey(p.id, v));
      if (f) { bytes += f.bytes; continue; }
      const b = await mediaBlob(p.id, v, p.variants); if (b) { await db.files.put({ key: fkey(p.id, v), photoId: p.id, variant: v, blob: b, bytes: b.size, pinned: 1, at: Date.now() }); bytes += b.size; }
    }
  }
  on(ps.length, ps.length);
  return bytes;
}
