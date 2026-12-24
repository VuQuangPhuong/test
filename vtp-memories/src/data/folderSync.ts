import { create as store } from 'zustand';
import type { Child } from '@/core/types';
import { uid } from '@/core/types';
import { albumFolder, childFor, tagsFor, tidyName } from '@/core/folderAlbum';
import { suggestTemplates } from '@/themes/suggest';
import { kvGet, kvSet } from './db';
import { allowed, folderApi, getFolders, ImportRun, markSeen, saveFolders, scanFolder, type SyncFolder } from './importer';
import { albumPhotosNow, flush, useLib } from './lib';
import { create, newAlbum, patch } from './repo';

/**
 * Thư mục trên máy tính → album trên web, không cần máy chủ.
 * Trình duyệt chỉ quét được khi trang đang mở; muốn chạy cả khi đã đóng thì dùng Sync Agent.
 */
interface S { folders: SyncFolder[]; ask: SyncFolder[]; busy: string | null; done: number; total: number }
export const useFolders = store<S>(() => ({ folders: [], ask: [], busy: null, done: 0, total: 0 }));

/** Mỗi thư mục nhớ album của mình theo mã: đổi tên album vẫn đúng, album đã xóa không tự mọc lại. */
export function folderAlbums(f: SyncFolder) {
  const key = 'folderAlbums:' + f.id, made = new Set<string>();
  let map: Record<string, string> | null = null;
  const albumFor = async (path: string): Promise<string | null> => {
    if (f.albumId) return f.albumId;
    map ??= await kvGet<Record<string, string>>(key, {});
    const dirs = albumFolder([f.name, ...path.split('/').slice(0, -1)]), k = dirs.join('/'), lib = useLib.getState();
    if (map[k]) { const a = lib.m.albums.get(map[k]!); return a?.deletedAt ? null : map[k]!; }
    const title = tidyName(dirs[dirs.length - 1]!), kid = childFor(title, lib.children as Child[]);
    const own = lib.albums.find((a) => (kid && a.childId === kid.id) || a.title.toLowerCase() === title.toLowerCase());
    const id = own?.id ?? (await create('albums', newAlbum({ title, tags: tagsFor(title), childId: kid?.id ?? null, status: 'published' }))).id;
    if (!own) made.add(id);
    map[k] = id; await kvSet(key, map);
    return id;
  };
  /** Chọn mẫu hợp với tên thư mục và bộ ảnh, chỉ cho album vừa được tạo. */
  const finish = async () => { await flush(); for (const id of made) { const a = useLib.getState().m.albums.get(id), t = a && suggestTemplates(a, albumPhotosNow(id))[0]; if (t && t !== a.templateId) await patch('albums', id, { templateId: t }); } };
  return { albumFor, finish };
}

export interface SyncResult { added: number; dup: number; failed: number }
export async function pullFolder(f: SyncFolder): Promise<SyncResult> {
  const inc = await scanFolder(f), out: SyncResult = { added: 0, dup: 0, failed: 0 };
  if (inc.length) {
    const fa = folderAlbums(f), run = new ImportRun(inc, { useGps: localStorage.getItem('vtp.gps') === '1', albumFor: fa.albumFor }, () => { const c = run.counts; useFolders.setState({ done: c.done + c.duplicate + c.failed, total: run.items.length }); });
    useFolders.setState({ busy: f.name, done: 0, total: inc.length });
    await run.run(); await fa.finish(); await markSeen(f, inc, run.items);
    const c = run.counts; out.added = c.done; out.dup = c.duplicate; out.failed = c.failed;
  } else await markSeen(f, [], []);
  return out;
}

/** Quét mọi thư mục đã cho phép. `ask` = true chỉ khi người dùng vừa bấm nút, vì trình duyệt đòi như vậy. */
export async function syncFolders(ask: boolean, only?: string): Promise<SyncResult | null> {
  if (!folderApi()) return null;
  const work = async (): Promise<SyncResult | null> => {
    const folders = await getFolders(), need: SyncFolder[] = [], sum: SyncResult = { added: 0, dup: 0, failed: 0 };
    useFolders.setState({ folders });
    try {
      for (const f of folders) {
        if (only && f.id !== only) continue;
        try {
          if (!(await allowed(f.handle, ask))) { need.push(f); continue; }
          const r = await pullFolder(f); sum.added += r.added; sum.dup += r.dup; sum.failed += r.failed;
        } catch { need.push(f); /* thư mục bị đổi tên hoặc ổ chưa cắm */ }
      }
    } finally { useFolders.setState({ busy: null, ask: need, folders: await getFolders() }); }
    return sum;
  };
  // Hai tab cùng mở thì chỉ một tab quét.
  return navigator.locks ? navigator.locks.request('vtp-folders', { ifAvailable: true }, (l) => (l ? work() : null)) : work();
}
export async function addFolder(albumId: string | null): Promise<SyncFolder | null> {
  let h: FileSystemDirectoryHandle;
  try { h = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'read', id: 'vtp' }); } catch { return null; }
  const old = await getFolders();
  for (const o of old) if (await o.handle.isSameEntry(h).catch(() => false)) return o;
  const f: SyncFolder = { id: uid(), name: h.name, handle: h, albumId, keepFolders: true };
  await saveFolders([...old, f]); useFolders.setState({ folders: [...old, f] });
  return f;
}
export async function dropFolder(id: string) { const n = (await getFolders()).filter((x) => x.id !== id); await saveFolders(n); useFolders.setState((s) => ({ folders: n, ask: s.ask.filter((x) => x.id !== id) })); }

let on = false;
/** Tự quét khi mở ứng dụng, khi quay lại cửa sổ và mỗi 2 phút trong lúc đang mở. */
export function startFolderSync(say: (r: SyncResult) => void) {
  if (on || !folderApi()) return; on = true;
  const go = async () => { if (document.hidden) return; const r = await syncFolders(false).catch(() => null); if (r?.added) say(r); };
  void go(); setInterval(() => void go(), 120_000); document.addEventListener('visibilitychange', () => void go());
}
