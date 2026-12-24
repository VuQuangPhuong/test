import type { Photo, Variant } from '@/core/types';
import { uid } from '@/core/types';
import { resolveTaken } from '@/core/dates';
import { sha256Hex } from '@/core/hash';
import { db, kvGet, kvSet } from './db';
import { addToAlbum, create, newAlbum } from './repo';
import { cloudOn, kick } from './cloudState';
import type { Processed } from './imageWorker';
import { fkey } from './files';

export interface Incoming { file: File; path: string }
export type ItemState = 'waiting' | 'working' | 'done' | 'duplicate' | 'failed';
export interface ImportItem { name: string; path: string; state: ItemState; error?: string; photoId?: string; dupOf?: string }
export interface ImportOpts { albumId?: string | null; keepFolders?: boolean; useGps?: boolean; /** Tự quyết định album theo đường dẫn (đồng bộ thư mục). */ albumFor?: (path: string) => Promise<string | null> }

const IMG = /\.(jpe?g|png|webp|heic|heif|gif|avif|bmp)$/i, VID = /\.(mp4|mov|m4v|webm)$/i;
export const isMedia = (f: { name: string; type: string }) => IMG.test(f.name) || VID.test(f.name) || /^(image|video)\//.test(f.type);
const isHeic = (f: File) => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/.test(f.type);

/* ---------- Nhóm Web Worker ---------- */
type Job = { file: Blob; source?: Blob; uhd: boolean; ok: (r: Processed) => void; no: (e: Error) => void };
let pool: { w: Worker; busy: Job | null }[] = [];
const waiting: Job[] = [];
function pump() {
  if (!pool.length) {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    pool = Array.from({ length: n }, () => {
      const slot: { w: Worker; busy: Job | null } = { w: new Worker(new URL('./imageWorker.ts', import.meta.url), { type: 'module' }), busy: null };
      slot.w.onmessage = (e) => { const j = slot.busy; slot.busy = null; if (e.data.ok) j?.ok(e.data.r); else j?.no(new Error(e.data.error)); pump(); };
      slot.w.onerror = (e) => { const j = slot.busy; slot.busy = null; j?.no(new Error(e.message || 'Không xử lý được ảnh')); pump(); };
      return slot;
    });
  }
  for (const s of pool) { if (s.busy) continue; const j = waiting.shift(); if (!j) break; s.busy = j; s.w.postMessage({ id: 0, file: j.file, source: j.source, uhd: j.uhd }); }
}
export const processImage = (file: Blob, source?: Blob, uhd = true) => new Promise<Processed>((ok, no) => { waiting.push({ file, source, uhd, ok, no }); pump(); });

async function heicToJpeg(f: File): Promise<Blob> {
  try { const b = await createImageBitmap(f); b.close(); return f; } catch { /* trình duyệt không đọc được HEIC → chuyển đổi */ }
  // Bản "csp" không dùng eval nên chạy được dưới Content-Security-Policy chặt. Chỉ tải khi gặp HEIC.
  const { heicTo } = await import('heic-to/csp');
  return heicTo({ blob: f, type: 'image/jpeg', quality: 0.95 });
}

async function processVideo(file: File): Promise<Processed & { duration: number; created: string | null }> {
  const sha256 = await sha256Hex(await file.arrayBuffer());
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise<void>((ok, no) => { v.onloadeddata = () => ok(); v.onerror = () => no(new Error('Trình duyệt không đọc được định dạng video này')); });
    v.currentTime = Math.min(1, v.duration / 3 || 0);
    await new Promise<void>((ok) => { v.onseeked = () => ok(); setTimeout(ok, 3000); });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    const poster = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Không tạo được ảnh đại diện'))), 'image/jpeg', 0.9));
    const r = await processImage(poster, undefined, false);
    return { ...r, sha256, w: v.videoWidth, h: v.videoHeight, exif: null, duration: Number.isFinite(v.duration) ? v.duration : 0, created: await mp4Created(file) };
  } finally { URL.revokeObjectURL(url); }
}
/** Đọc thời điểm quay trong hộp mvhd (giây tính từ 1904, UTC) rồi đổi sang giờ Việt Nam. */
export async function mp4Created(f: Blob): Promise<string | null> {
  for (const [a, b] of [[0, 1 << 20], [Math.max(0, f.size - (2 << 20)), f.size]] as const) {
    const u = new Uint8Array(await f.slice(a, b).arrayBuffer());
    for (let i = 4; i < u.length - 24; i++) {
      if (u[i] === 0x6d && u[i + 1] === 0x76 && u[i + 2] === 0x68 && u[i + 3] === 0x64) {
        const dv = new DataView(u.buffer, i + 4);
        const s = dv.getUint8(0) === 1 ? Number(dv.getBigUint64(4)) : dv.getUint32(4);
        const ms = (s - 2082844800) * 1000;
        if (ms > 631152000000 && ms < Date.now() + 864e5) return new Date(ms + 7 * 3600e3).toISOString().slice(0, 19);
      }
    }
  }
  return null;
}

const dms = (v: unknown, ref: unknown): number | null => {
  if (typeof v === 'number') return v;
  if (!Array.isArray(v) || v.length < 3) return null;
  const n = v.map(Number); const x = n[0]! + n[1]! / 60 + n[2]! / 3600;
  return Number.isFinite(x) ? (ref === 'S' || ref === 'W' ? -x : x) : null;
};

const isVideo = (f: File) => VID.test(f.name) || f.type.startsWith('video/');
export const processAny = async (f: File): Promise<Processed & { duration?: number; created?: string | null }> => (isVideo(f) ? processVideo(f) : processImage(f, isHeic(f) ? await heicToJpeg(f) : undefined));

/** Hai bản giống hệt nhau trong cùng một lượt nhập cũng chỉ tạo một ảnh. */
const claimed = new Map<string, Promise<unknown>>();
/** Nhập một file. File gốc giữ nguyên từng byte. */
export async function importOne(inc: Incoming, opts: ImportOpts): Promise<{ state: 'done' | 'duplicate'; photo: Photo }> {
  const { file } = inc;
  const video = isVideo(file), r = await processAny(file), created = r.created ?? null, duration = r.duration ?? null;
  let release = () => {};
  while (claimed.has(r.sha256)) await claimed.get(r.sha256);
  claimed.set(r.sha256, new Promise<void>((ok) => { release = ok; }));
  try { return await store(inc, opts, r, created, duration, video); } finally { claimed.delete(r.sha256); release(); }
}
async function store(inc: Incoming, opts: ImportOpts, r: Processed, created: string | null, duration: number | null, video: boolean): Promise<{ state: 'done' | 'duplicate'; photo: Photo }> {
  const { file } = inc;
  const dup = (await db.photos.where('sha256').equals(r.sha256).toArray()).find((p) => !p.deletedAt);
  if (dup) return { state: 'duplicate', photo: dup };

  const folder = inc.path.includes('/') ? inc.path.slice(0, inc.path.lastIndexOf('/')) : '';
  const t = resolveTaken({ exif: r.exif, metadataDate: created, fileName: file.name, folderPath: folder, mtime: file.lastModified || null });
  const id = uid(), now = Date.now();
  const blobs: [Variant, Blob | null][] = [['thumb', r.thumb], ['preview', r.preview], ['fhd', r.fhd], ['uhd', r.uhd], ['original', file]];
  const variants = blobs.filter(([, b]) => b).map(([v]) => v);
  const tall = r.h > r.w;
  await db.transaction('rw', db.files, db.uploads, async () => {
    await db.files.bulkPut(blobs.filter(([, b]) => b).map(([variant, b]) => ({ key: fkey(id, variant), photoId: id, variant, blob: b!, bytes: b!.size, pinned: 0 as const, at: now })));
    if (cloudOn()) await db.uploads.bulkPut(blobs.filter(([, b]) => b).map(([variant, b], i) => ({ key: fkey(id, variant), photoId: id, variant, status: 'waiting' as const, bytes: b!.size, sent: 0, attempts: 0, at: now + i })));
  });
  const photo = await create('photos', {
    id, sha256: r.sha256, phash: r.phash, w: r.w, h: r.h, mime: file.type || (video ? 'video/mp4' : 'image/jpeg'), kind: video ? 'video' : 'image', bytes: file.size,
    takenAt: t.takenAt, takenSource: t.source, takenGuessed: t.guessed, tzOffset: t.tzOffset, favorite: false, focalX: 0.5, focalY: tall ? 0.38 : 0.45, eventId: null, peopleIds: [], tags: [], variants, durationSec: duration,
  });
  const ex = r.exif;
  await create('photoMeta', {
    id, fileName: file.name, folderPath: folder, fileMtime: file.lastModified, camera: [ex?.Make, ex?.Model].filter(Boolean).join(' ') || undefined, lens: ex?.LensModel as string | undefined,
    lat: opts.useGps ? dms(ex?.GPSLatitude, ex?.GPSLatitudeRef) : null, lng: opts.useGps ? dms(ex?.GPSLongitude, ex?.GPSLongitudeRef) : null,
  });
  return { state: 'done', photo };
}

/** Bộ chạy nhập ảnh: có tạm dừng, tiếp tục, thử lại từng ảnh lỗi. */
export class ImportRun {
  items: ImportItem[];
  paused = false; stopped = false; running = false;
  private next = 0; private wake: (() => void)[] = [];
  private folders = new Map<string, string>();
  private lock: Promise<unknown> = Promise.resolve();
  constructor(private inc: Incoming[], private opts: ImportOpts, private changed: () => void) {
    this.items = inc.map((i) => ({ name: i.file.name, path: i.path, state: 'waiting' }));
  }
  get counts() { const c = { waiting: 0, working: 0, done: 0, duplicate: 0, failed: 0 }; this.items.forEach((i) => c[i.state]++); return c; }
  pause() { this.paused = true; this.changed(); }
  resume() { this.paused = false; this.wake.splice(0).forEach((f) => f()); this.changed(); }
  stop() { this.stopped = true; this.resume(); }
  async retryFailed() { this.items.forEach((i) => { if (i.state === 'failed') i.state = 'waiting'; }); this.next = 0; await this.run(); }
  private async albumFor(path: string): Promise<string | null> {
    if (this.opts.albumFor) { const job = this.lock.then(() => this.opts.albumFor!(path)); this.lock = job.catch(() => null); return job; }
    if (!this.opts.keepFolders) return this.opts.albumId ?? null;
    const parts = path.split('/').slice(0, -1);
    if (!parts.length) return this.opts.albumId ?? null;
    // Tuần tự hóa để hai ảnh cùng thư mục không tạo hai album.
    const job = this.lock.then(async () => {
      let parent = this.opts.albumId ?? null, key = '';
      for (const p of parts) {
        key += '/' + p;
        let id = this.folders.get(key);
        if (!id) {
          const ex = (await db.albums.toArray()).find((a) => !a.deletedAt && a.title === p && (a.parentId ?? null) === parent);
          id = ex?.id ?? (await create('albums', newAlbum({ title: p, parentId: parent }))).id;
          this.folders.set(key, id);
        }
        parent = id;
      }
      return parent;
    });
    this.lock = job.catch(() => null);
    return job;
  }
  async run() {
    if (this.running) return;
    this.running = true;
    const worker = async () => {
      while (!this.stopped) {
        if (this.paused) await new Promise<void>((ok) => this.wake.push(ok));
        while (this.next < this.items.length && this.items[this.next]!.state !== 'waiting') this.next++;
        const i = this.next++;
        const it = this.items[i];
        if (!it || this.stopped) return;
        it.state = 'working'; this.changed();
        try {
          const r = await importOne(this.inc[i]!, this.opts);
          const album = await this.albumFor(it.path);
          if (album) { const job = this.lock.then(() => addToAlbum(album, [r.photo.id])); this.lock = job.catch(() => null); await job; }
          it.state = r.state; it.photoId = r.photo.id;
        } catch (e) {
          it.state = 'failed';
          it.error = e instanceof DOMException && e.name === 'QuotaExceededError' ? 'Máy đã hết chỗ trống' : /decode|source image/i.test(String(e)) ? 'File lỗi hoặc không phải ảnh' : e instanceof Error ? e.message : String(e);
        }
        this.changed();
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    this.running = false;
    kick(); this.changed();
  }
}

/* ---------- Lấy file từ kéo thả / thư mục ---------- */
export async function fromDrop(dt: DataTransfer): Promise<Incoming[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return [...dt.files].filter(isMedia).map((file) => ({ file, path: file.name }));
  const out: Incoming[] = [];
  const walk = async (e: FileSystemEntry, base: string): Promise<void> => {
    if (e.isFile) { const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)); if (isMedia(file)) out.push({ file, path: base + file.name }); return; }
    const rd = (e as FileSystemDirectoryEntry).createReader();
    for (;;) { const b = await new Promise<FileSystemEntry[]>((ok, no) => rd.readEntries(ok, no)); if (!b.length) break; for (const c of b) await walk(c, base + e.name + '/'); }
  };
  for (const e of entries) await walk(e, '');
  return out;
}
export const fromInput = (l: FileList): Incoming[] => [...l].filter(isMedia).map((file) => ({ file, path: file.webkitRelativePath || file.name }));

/* ---------- Đồng bộ thư mục (File System Access API) ---------- */
export interface SyncFolder { id: string; name: string; handle: FileSystemDirectoryHandle; albumId?: string | null; keepFolders: boolean; lastScan?: number }
export const folderApi = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;
export const getFolders = () => kvGet<SyncFolder[]>('syncFolders', []);
export const saveFolders = (f: SyncFolder[]) => kvSet('syncFolders', f);
type Perm = { queryPermission(o: object): Promise<string>; requestPermission(o: object): Promise<string> };
export async function allowed(h: FileSystemDirectoryHandle, ask: boolean) {
  const p = h as unknown as Perm;
  if ((await p.queryPermission({ mode: 'read' })) === 'granted') return true;
  return ask && (await p.requestPermission({ mode: 'read' })) === 'granted';
}
/** Chỉ đọc, chỉ trong thư mục đã cấp quyền; bỏ qua file đã quét (tên + dung lượng + ngày sửa). */
export async function scanFolder(f: SyncFolder): Promise<Incoming[]> {
  const seen = new Set(await kvGet<string[]>('seen:' + f.id, []));
  const out: Incoming[] = [];
  const walk = async (d: FileSystemDirectoryHandle, base: string) => {
    for await (const h of (d as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory') { await walk(h as FileSystemDirectoryHandle, base + h.name + '/'); continue; }
      const file = await (h as FileSystemFileHandle).getFile();
      if (isMedia(file) && !seen.has(sig(base + file.name, file))) out.push({ file, path: base + file.name });
    }
  };
  await walk(f.handle, '');
  return out;
}
const sig = (p: string, f: File) => `${p}|${f.size}|${f.lastModified}`;
export async function markSeen(f: SyncFolder, inc: Incoming[], items: ImportItem[]) {
  const seen = await kvGet<string[]>('seen:' + f.id, []);
  inc.forEach((x, i) => { if (items[i]!.state === 'done' || items[i]!.state === 'duplicate') seen.push(sig(x.path, x.file)); });
  await kvSet('seen:' + f.id, [...new Set(seen)]);
  await saveFolders((await getFolders()).map((g) => (g.id === f.id ? { ...g, lastScan: Date.now() } : g)));
}
