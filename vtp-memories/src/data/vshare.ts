import type { Album, BookPage, Photo, Variant } from '@/core/types';
import { pagesOf } from './books';
import { db, kvGet, kvSet } from './db';
import { useFolders } from './folderSync';
import { albumPhotosNow, flush, useLib } from './lib';

/**
 * Chia sẻ qua Vercel: thư viện và ảnh gốc ở nguyên trên máy, chỉ bản xem đã bỏ GPS
 * của album được chọn mới lên kho Blob riêng tư. Máy chủ ở thư mục api/.
 */
export const onVercel = import.meta.env.VITE_ON_VERCEL === '1';
/** Chừa lại một phần của gói miễn phí 1 GB. */
export const FREE_BYTES = 950e6;
const KEY = 'vtp.vkey';
export interface VLink { id: string; token: string; label: string; album_ids: string[]; titles: string[]; has_pin: boolean; expires_at: string | null; revoked_at: string | null; allow_download: boolean; allow_comments: boolean; allow_reactions: boolean; allow_upload: boolean; created_at: string; updated_at: string; auto: boolean; all: boolean; hash: string; photos: Record<string, number> }
export interface NewLink { label: string; pin: string; expiresAt: string | null; download: boolean; auto: boolean; all: boolean }

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const r = await fetch(url, init), j = (await r.json().catch(() => ({ message: 'Máy chủ không phản hồi đúng.' }))) as { message?: string; error?: string };
  if (!r.ok) throw Object.assign(new Error(j.message ?? 'Máy chủ báo lỗi.'), { code: j.error });
  return j as T;
}
const post = <T,>(body: object, key?: string) => send<T>('/api/share', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-vtp-key': encodeURIComponent(key) } : {}) }, body: JSON.stringify(body) });
export const guestFn = <T,>(body: object) => post<T>(body);
export const vKey = () => localStorage.getItem(KEY) ?? '';
const own = <T,>(body: object) => post<T>(body, vKey());
export const vStatus = () => send<{ blob: boolean; password: boolean }>('/api/share', {});
export async function vLogin(key: string) { await post({ action: 'links' }, key); localStorage.setItem(KEY, key); }
export const vLogout = () => localStorage.removeItem(KEY);
export const vLinks = async () => (await own<{ links: VLink[] }>({ action: 'links' })).links;
export const alive = (l: VLink) => !l.revoked_at && (!l.expires_at || Date.parse(l.expires_at) > Date.now());
export const usedBytes = (ls: VLink[]) => { const m = new Map<string, number>(); for (const l of ls) if (alive(l)) for (const [k, v] of Object.entries(l.photos)) m.set(k, v); return [...m.values()].reduce((a, b) => a + b, 0); };

/* ---------- Bản chụp nội dung album ---------- */
const guestPhoto = (p: Photo, order: number) => ({ id: p.id, w: p.w, h: p.h, kind: 'image', taken_at: p.takenAt, taken_guessed: p.takenGuessed, favorite: p.favorite, focal_x: p.focalX, focal_y: p.focalY, place: p.place, caption: p.caption, variants: ['thumb', 'fhd'], phash: p.phash, order });
const guestAlbum = (a: Album) => ({ id: a.id, title: a.title, place: a.place, start_date: a.startDate, end_date: a.endDate, participants: a.participants, description: a.description, intro: a.intro, journal: a.journal, outro: a.outro, template_id: a.templateId, cover_photo_id: a.coverPhotoId, sort_mode: a.sortMode });
interface Snapshot { albums: ReturnType<typeof guestAlbum>[]; books: { album_id: string; template_id: string; pages: BookPage[] }[]; photos: Record<string, ReturnType<typeof guestPhoto>[]> }
/** `all`: mọi album không ẩn. Ngược lại chỉ album được chọn và chưa bị đưa về mức riêng tư. */
export function snapshot(ids: string[], all: boolean): Snapshot {
  const s = useLib.getState(), list = all ? s.albums.filter((a) => a.kind === 'album' && albumPhotosNow(a.id).length) : ids.map((x) => s.m.albums.get(x)).filter((a): a is Album => !!a && a.privacy !== 'private' && a.privacy !== 'family');
  const albums = list.filter((a) => !a.hidden && !a.deletedAt);
  return {
    albums: albums.map(guestAlbum),
    // Chỉ gửi sách đã chỉnh tay; sách tự dàn thì máy người xem tự dàn lại.
    books: albums.filter((a) => s.books.get(a.id)).map((a) => ({ album_id: a.id, template_id: a.templateId, pages: pagesOf(a) })),
    photos: Object.fromEntries(albums.map((a) => [a.id, albumPhotosNow(a.id).map(guestPhoto)])),
  };
}
const hashOf = async (s: Snapshot) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(s))))].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Không bao giờ lấy bản gốc: bản gốc còn GPS và thông tin máy ảnh. */
async function shareFile(id: string, want: Variant[]): Promise<Blob | null> { for (const v of want) { const f = await db.files.get(`${id}/${v}`); if (f) return f.blob; } return null; }

let busy: Promise<unknown> = Promise.resolve();
/** Đăng mới hoặc cập nhật; chỉ tải lên những ảnh chưa có trên máy chủ. Các lượt đăng xếp hàng, không chạy chồng. */
export function publish(o: { link?: VLink; albumIds: string[]; make?: NewLink }, on: (d: number, t: number) => void = () => {}): Promise<VLink> {
  const job = busy.then(() => publishNow(o, on)); busy = job.catch(() => {}); return job;
}
async function publishNow({ link, albumIds, make }: Parameters<typeof publish>[0], on: (d: number, t: number) => void): Promise<VLink> {
  await flush();
  const snap = snapshot(albumIds, link?.all ?? make?.all ?? false), hash = await hashOf(snap), sent = await kvGet<Record<string, [number, number]>>('vsent', {}), links = await vLinks(), sizes: Record<string, number> = {}, have: Record<string, number> = Object.assign({}, ...links.filter(alive).map((l) => l.photos));
  // Lượt trước đứt giữa chừng thì không gửi lại những ảnh đã gửi (máy chủ giữ chúng một giờ).
  for (const [k, [n, at]] of Object.entries(sent)) if (at > Date.now() - 50 * 60e3) have[k] ??= n; else delete sent[k];
  const ids = [...new Set(Object.values(snap.photos).flat().map((p) => p.id))], todo = ids.filter((x) => !(x in have)), bad = new Set<string>();
  for (const x of ids) if (x in have) sizes[x] = have[x]!;
  let used = usedBytes(links), done = 0; on(0, todo.length);
  const work = async () => {
    for (let id = todo.shift(); id; id = todo.shift()) {
      const view = await shareFile(id, ['fhd', 'preview', 'thumb']), thumb = await shareFile(id, ['thumb', 'preview', 'fhd']);
      if (!view || !thumb) { bad.add(id); on(++done, total); continue; }
      if ((used += view.size + thumb.size) > FREE_BYTES) { todo.length = 0; throw Object.assign(new Error('Kho ảnh miễn phí sắp đầy (1 GB). Hãy thu hồi bớt đường link cũ hoặc chọn ít album hơn.'), { code: 'full' }); }
      for (const [v, b] of [['t', thumb], ['v', view]] as const) await send(`/api/photo?id=${id}&v=${v}`, { method: 'PUT', headers: { 'x-vtp-key': encodeURIComponent(vKey()), 'content-type': b.type || 'image/webp' }, body: b });
      sizes[id] = view.size + thumb.size; sent[id] = [sizes[id]!, Date.now()]; await kvSet('vsent', sent); on(++done, total);
    }
  }, total = todo.length;
  await Promise.all([work(), work(), work(), work()]);
  if (bad.size) for (const k of Object.keys(snap.photos)) snap.photos[k] = snap.photos[k]!.filter((p) => !bad.has(p.id));
  const r = await own<{ link: VLink }>({ action: 'publish', id: link?.id, snapshot: snap, sizes, hash, ...(make ?? {}) });
  const mine = await mineLinks(); mine[r.link.id] = r.link; await kvSet('vlinks', mine); await kvSet('vsent', {});
  return r.link;
}
export async function revoke(id: string) { await own({ action: 'revoke', id }); const mine = await kvGet<Record<string, VLink>>('vlinks', {}); delete mine[id]; await kvSet('vlinks', mine); }
/** Đường link do máy này tạo; máy khác không có đủ album nên không được cập nhật đè. */
export const mineLinks = () => kvGet<Record<string, VLink>>('vlinks', {});

const rest = new Map<string, number>();
/** Ảnh mới trong thư mục → album → đường link đã gửi. Chỉ gửi khi nội dung thật sự đổi, để không phí hạn mức. */
export async function autoPublish(): Promise<number> {
  if (!vKey() || useFolders.getState().busy) return 0;
  let n = 0; const mine = await mineLinks();
  for (const l of Object.values(mine)) {
    if (!alive(l)) { delete mine[l.id]; await kvSet('vlinks', mine); continue; }
    if (!l.auto || (rest.get(l.id) ?? 0) > Date.now() || (await hashOf(snapshot(l.album_ids, l.all))) === l.hash) continue;
    try { await publish({ link: l, albumIds: l.album_ids }); n++; } catch (e) {
      // Link đã thu hồi ở máy khác thì thôi hẳn; lỗi khác thì nghỉ 15 phút, tránh gõ cửa liên tục làm cạn hạn mức.
      if ((e as { code?: string }).code === 'gone') { const m = await mineLinks(); delete m[l.id]; await kvSet('vlinks', m); } else rest.set(l.id, Date.now() + 15 * 60e3);
    }
  }
  return n;
}
let started = false;
export function startAutoPublish() {
  if (!onVercel || started) return; started = true;
  const go = () => { void autoPublish().catch(() => { /* mất mạng hoặc link đã thu hồi: lượt sau thử lại */ }); };
  setTimeout(go, 5000); setInterval(go, 90_000);
}
