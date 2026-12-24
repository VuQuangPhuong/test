import { create as store } from 'zustand';
import type { Album, BookPage } from '@/core/types';
import { fileSafe } from '@/ui/kit';
import { pagesOf } from './books';
import { kvGet, kvSet } from './db';
import { bookPdf } from './exporter';
import { useFolders } from './folderSync';
import { folderApi, getFolders } from './importer';
import { albumPhotosNow, flush, useLib } from './lib';

/**
 * Thư mục chia sẻ (ví dụ trong OneDrive): ứng dụng ghi mỗi album được chọn thành một file PDF và giữ cho nó luôn mới.
 * Người nhận mở bằng link của OneDrive. PDF là hình đã dàn trang nên không mang theo GPS hay thông tin máy ảnh.
 * Chỉ ghi và xóa những file do chính ứng dụng tạo ra.
 */
export interface PubState { handle: FileSystemDirectoryHandle; name: string; albums: string[]; files: Record<string, { name: string; sig: string; at: number }>; url?: string; until?: string }
interface S { cfg: PubState | null; ready: boolean; ask: boolean; busy: { title: string; d: number; t: number } | null; error: string }
export const usePub = store<S>(() => ({ cfg: null, ready: false, ask: false, busy: null, error: '' }));
const KEY = 'pubFolder';
export async function loadPub() { const cfg = await kvGet<PubState | null>(KEY, null); usePub.setState({ cfg, ready: true }); return cfg; }
/** Luôn đọc lại rồi mới sửa: người dùng có thể đổi lựa chọn trong lúc đang ghi file. */
async function edit(f: (c: PubState) => void) { const c = await kvGet<PubState | null>(KEY, null); if (!c) return; f(c); await kvSet(KEY, c); usePub.setState({ cfg: { ...c } }); }

type Perm = { queryPermission(o: object): Promise<string>; requestPermission(o: object): Promise<string> };
async function canWrite(h: FileSystemDirectoryHandle, ask: boolean) {
  const p = h as unknown as Perm, o = { mode: 'readwrite' };
  return (await p.queryPermission(o)) === 'granted' || (ask && (await p.requestPermission(o)) === 'granted');
}
export async function choosePub(): Promise<boolean> {
  let h: FileSystemDirectoryHandle;
  try { h = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'vtp-chia-se' }); } catch { return false; }
  // Chia sẻ nhầm thư mục ảnh gốc là lộ cả GPS lẫn mọi ảnh riêng tư, nên chặn ngay từ đây.
  for (const f of await getFolders()) if ((await f.handle.resolve(h).catch(() => null)) || (await h.resolve(f.handle).catch(() => null))) throw new Error(`Thư mục này dính với thư mục ảnh gốc “${f.name}”. Hãy tạo một thư mục riêng, ví dụ VTP_CHIA_SE, nằm ngoài thư mục ảnh.`);
  const old = await kvGet<PubState | null>(KEY, null), same = old && (await old.handle.isSameEntry(h).catch(() => false));
  await kvSet(KEY, same ? { ...old, handle: h } : { handle: h, name: h.name, albums: old?.albums ?? [], files: {} });
  await loadPub(); usePub.setState({ ask: false });
  return true;
}
export async function dropPub() { await kvSet(KEY, null); usePub.setState({ cfg: null, ask: false }); }
export const setPubAlbum = (id: string, on: boolean) => edit((c) => { c.albums = on ? [...new Set([...c.albums, id])] : c.albums.filter((x) => x !== id); });
export const setPubLink = (url: string, until: string) => edit((c) => { c.url = url || undefined; c.until = until || undefined; });

/** Bỏ mã trang và mã khung vì chúng đổi mỗi lần dàn lại, dù hình không đổi. */
async function sigOf(a: Album, pages: BookPage[]) {
  const ph = albumPhotosNow(a.id).map((p) => [p.id, p.focalX, p.focalY, p.variants.length]);
  const s = JSON.stringify([a.title, pages, ph], (k, v) => (k === 'id' ? undefined : v));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const exists = (h: FileSystemDirectoryHandle, n: string) => h.getFileHandle(n).then(() => true, () => false);
const remove = (h: FileSystemDirectoryHandle, n: string) => h.removeEntry(n).catch((e: DOMException) => { if (e.name !== 'NotFoundError') throw e; });

const pending = new Map<string, string>();
/** `now` = người dùng vừa bấm. Khi chạy tự động thì đợi nội dung đứng yên một nhịp, tránh xuất liên tục lúc đang chỉnh. */
export async function updatePub(now: boolean): Promise<number | null> {
  if (!folderApi()) return null;
  const work = async (): Promise<number | null> => {
    const c = await loadPub(); if (!c) return null;
    let n = 0;
    try {
      if (!(await canWrite(c.handle, now))) { usePub.setState({ ask: true }); return null; }
      usePub.setState({ ask: false, error: '' }); await flush();
      const lib = useLib.getState(), live = (id: string) => { const a = lib.m.albums.get(id); return a && !a.deletedAt && !a.hidden && albumPhotosNow(id).length ? a : null; };
      for (const [id, f] of Object.entries(c.files)) if (!c.albums.includes(id) || !live(id)) { await remove(c.handle, f.name); await edit((x) => { delete x.files[id]; }); n++; }
      for (const id of c.albums) {
        const a = live(id); if (!a) continue;
        const cur = usePub.getState().cfg, f = cur?.files[id]; if (!cur?.albums.includes(id)) continue;
        const pages = pagesOf(a), sig = await sigOf(a, pages);
        if (f?.sig === sig && (await exists(c.handle, f.name))) { pending.delete(id); continue; }
        if (!now && f && pending.get(id) !== sig) { pending.set(id, sig); continue; }
        const mine = new Set(Object.values(cur.files).map((x) => x.name)), base = fileSafe(a.title);
        let name = `${base}.pdf`;
        for (let i = 2; f?.name !== name && (mine.has(name) || (await exists(c.handle, name))); i++) name = `${base} (${i}).pdf`;
        usePub.setState({ busy: { title: a.title, d: 0, t: pages.length } });
        const pdf = await bookPdf(pages, { dpi: 150, bleed: false, title: a.title }, (d, t) => usePub.setState({ busy: { title: a.title, d, t } }));
        // Bỏ chọn trong lúc đang dựng PDF thì không ghi ra nữa.
        if (!(await kvGet<PubState | null>(KEY, null))?.albums.includes(id)) continue;
        const w = await (await c.handle.getFileHandle(name, { create: true })).createWritable(); await w.write(pdf); await w.close();
        await edit((x) => { x.files[id] = { name, sig, at: Date.now() }; });
        if (f && f.name !== name) await remove(c.handle, f.name);
        pending.delete(id); n++;
      }
      return n;
    } catch (e) {
      usePub.setState({ error: (e as DOMException).name === 'NotFoundError' ? `Không thấy thư mục “${c.name}” nữa. Hãy chọn lại.` : 'Chưa ghi được vào thư mục chia sẻ. Kiểm tra chỗ trống trên ổ đĩa rồi thử lại.' }); return null;
    } finally { usePub.setState({ busy: null }); }
  };
  return navigator.locks ? navigator.locks.request('vtp-public', now ? {} : { ifAvailable: true }, (l) => (l ? work() : null)) : work();
}
let on = false;
export function startPub(say: (n: number) => void) {
  if (on || !folderApi()) return; on = true;
  const go = async () => { if (useFolders.getState().busy || usePub.getState().busy) return; const n = await updatePub(false).catch(() => null); if (n) say(n); };
  void loadPub(); setTimeout(() => void go(), 6000); setInterval(() => void go(), 45_000);
}
