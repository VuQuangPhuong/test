import type { Album, AlbumPhoto, Base, Photo } from '@/core/types';
import { uid } from '@/core/types';
import { insertOrder } from '@/core/order';
import { db, type Entities, type EntityName, type VtpDB } from './db';
import { cloudOn, kick } from './cloudState';

const TRASH_DAYS = 30;
type Tbl = { add(x: unknown): Promise<unknown>; put(x: unknown): Promise<unknown>; get(id: string): Promise<Base | undefined>; bulkAdd(x: unknown[]): Promise<unknown>; bulkPut(x: unknown[]): Promise<unknown> };
export const tbl = (d: VtpDB, t: EntityName) => d.table(t) as unknown as Tbl;

const clean = (o: object) => { const { rev: _r, ...x } = o as Record<string, unknown>; void _r; return x; };

/** Mọi thay đổi đi qua đây: ghi máy trước, xếp hàng đồng bộ sau. */
export async function create<K extends EntityName>(t: K, data: Omit<Entities[K], keyof Base> & Partial<Base>): Promise<Entities[K]> {
  const [r] = await createMany(t, [data]);
  return r!;
}
export async function createMany<K extends EntityName>(t: K, rows: (Omit<Entities[K], keyof Base> & Partial<Base>)[]): Promise<Entities[K][]> {
  const now = Date.now();
  const out = rows.map((r) => ({ id: uid(), createdAt: now, updatedAt: now, deletedAt: null, ...r })) as unknown as Entities[K][];
  await db.transaction('rw', db.table(t), db.outbox, async () => {
    await tbl(db, t).bulkPut(out);
    if (cloudOn()) await db.outbox.bulkAdd(out.map((o) => ({ table: t, id: o.id, op: 'insert' as const, patch: clean(o), base: {}, at: now })));
  });
  kick();
  return out;
}

export async function patch<K extends EntityName>(t: K, id: string, p: Partial<Entities[K]>): Promise<void> {
  await patchMany(t, [[id, p]]);
}
export async function patchMany<K extends EntityName>(t: K, list: [string, Partial<Entities[K]>][]): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.table(t), db.outbox, async () => {
    for (const [id, p] of list) {
      const cur = (await tbl(db, t).get(id)) as Record<string, unknown> | undefined;
      if (!cur) continue;
      const diff: Record<string, unknown> = {}, base: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(p)) if (JSON.stringify(cur[k] ?? null) !== JSON.stringify(v ?? null)) { diff[k] = v ?? null; base[k] = cur[k] ?? null; }
      if (!Object.keys(diff).length) continue;
      diff.updatedAt = now;
      await tbl(db, t).put({ ...cur, ...diff });
      if (cloudOn()) await db.outbox.add({ table: t, id, op: 'patch', patch: diff, base, at: now });
    }
  });
  kick();
}

export const trash = (t: EntityName, id: string) => patch(t, id, { deletedAt: Date.now() } as never);
export const restore = (t: EntityName, id: string) => patch(t, id, { deletedAt: null } as never);
export const alive = <T extends Base>(xs: T[]) => xs.filter((x) => !x.deletedAt);

/** Xóa hẳn những mục nằm trong thùng rác quá 30 ngày (chỉ trong ứng dụng; không đụng tới file trên máy tính). */
export async function purgeTrash(now = Date.now(), only?: { t: EntityName; id: string }): Promise<number> {
  const limit = now - TRASH_DAYS * 864e5;
  let n = 0;
  for (const t of ['photos', 'albums', 'letters', 'milestones', 'events'] as EntityName[]) {
    const rows = (await db.table(t).toArray()) as Base[];
    const dead = rows.filter((r) => (only ? only.t === t && only.id === r.id : r.deletedAt && r.deletedAt < limit)).map((r) => r.id);
    if (!dead.length) continue;
    n += dead.length;
    await db.table(t).bulkDelete(dead);
    if (t === 'photos') { await db.files.where('photoId').anyOf(dead).delete(); await db.uploads.where('photoId').anyOf(dead).delete(); await db.photoMeta.bulkDelete(dead); await db.albumPhotos.where('photoId').anyOf(dead).delete(); }
    if (t === 'albums') { await db.albumPhotos.where('albumId').anyOf(dead).delete(); await db.books.where('albumId').anyOf(dead).delete(); }
  }
  return n;
}

/* ---------- Album ---------- */
export const apId = (albumId: string, photoId: string) => `${albumId}_${photoId}`;

export const newAlbum = (o: Partial<Album> & { title: string }): Omit<Album, keyof Base> & Partial<Base> => ({
  kind: 'album', parentId: null, coverPhotoId: null, templateId: 'little-family', privacy: 'private', order: Date.now(), status: 'draft',
  favorite: false, hidden: false, sortMode: 'time', childId: null, tags: [], ...o,
});

export async function albumPhotos(albumId: string): Promise<Photo[]> {
  const album = await db.albums.get(albumId);
  const links = alive(await db.albumPhotos.where('albumId').equals(albumId).toArray());
  const ph = await db.photos.bulkGet(links.map((l) => l.photoId));
  return sortAlbum(album, links, ph.filter((p): p is Photo => !!p && !p.deletedAt));
}
export function sortAlbum(album: Pick<Album, 'sortMode'> | undefined, links: AlbumPhoto[], photos: Photo[]): Photo[] {
  if (album?.sortMode === 'manual') {
    const o = new Map(links.map((l) => [l.photoId, l.order]));
    return photos.sort((a, b) => (o.get(a.id) ?? 0) - (o.get(b.id) ?? 0));
  }
  return photos.sort(byTime);
}
/** Ảnh chưa rõ ngày luôn ở cuối, không chen vào giữa câu chuyện. */
export const byTime = (a: Photo, b: Photo) => (a.takenAt || '9') < (b.takenAt || '9') ? -1 : (a.takenAt || '9') > (b.takenAt || '9') ? 1 : a.id < b.id ? -1 : 1;

/** Thêm ảnh vào album: một ảnh gốc, nhiều album; giữ nguyên thứ tự đã xếp tay. */
export async function addToAlbum(albumId: string, photoIds: string[]): Promise<number> {
  const album = await db.albums.get(albumId);
  const have = await db.albumPhotos.where('albumId').equals(albumId).toArray();
  const byId = new Map(have.map((h) => [h.photoId, h]));
  const ph = new Map((await db.photos.bulkGet([...new Set([...have.map((h) => h.photoId), ...photoIds])])).filter(Boolean).map((p) => [p!.id, p!]));
  const list = alive(have).map((h) => ({ id: h.id, order: h.order, takenAt: ph.get(h.photoId)?.takenAt ?? '' }));
  const add: Omit<AlbumPhoto, 'createdAt' | 'updatedAt'>[] = [];
  const back: [string, Partial<AlbumPhoto>][] = [];
  for (const pid of [...new Set(photoIds)].sort((a, b) => ((ph.get(a)?.takenAt ?? '') < (ph.get(b)?.takenAt ?? '') ? -1 : 1))) {
    const ex = byId.get(pid);
    if (ex && !ex.deletedAt) continue;
    const at = ph.get(pid)?.takenAt ?? '';
    const order = album?.sortMode === 'manual' ? insertOrder(list, at) : list.length + 1;
    list.push({ id: apId(albumId, pid), order, takenAt: at });
    if (ex) back.push([ex.id, { deletedAt: null, order }]);
    else add.push({ id: apId(albumId, pid), albumId, photoId: pid, order });
  }
  if (add.length) await createMany('albumPhotos', add);
  if (back.length) await patchMany('albumPhotos', back);
  return add.length + back.length;
}
export const removeFromAlbum = (albumId: string, photoIds: string[]) => patchMany('albumPhotos', photoIds.map((p) => [apId(albumId, p), { deletedAt: Date.now() }]));

export async function setManualOrder(albumId: string, ids: string[]) {
  await patchMany('albumPhotos', ids.map((p, i) => [apId(albumId, p), { order: i + 1 }]));
  await patch('albums', albumId, { sortMode: 'manual' });
}
export async function movePhotos(from: string, to: string, ids: string[]) { await addToAlbum(to, ids); await removeFromAlbum(from, ids); }
export async function mergeAlbums(target: string, others: string[]) {
  for (const o of others) { await addToAlbum(target, (await albumPhotos(o)).map((p) => p.id)); await trash('albums', o); }
}
export async function splitAlbum(from: string, ids: string[], title: string): Promise<Album> {
  const src = await db.albums.get(from);
  const a = await create('albums', newAlbum({ title, templateId: src?.templateId, parentId: src?.parentId ?? null, privacy: src?.privacy ?? 'private' }));
  await movePhotos(from, a.id, ids);
  return a;
}
/** Nhân bản bố cục: giữ thiết kế, khung ảnh để trống cho ảnh mới. */
export async function cloneLayout(albumId: string): Promise<Album> {
  const src = (await db.albums.get(albumId))!;
  const a = await create('albums', newAlbum({ title: `${src.title} (bố cục mới)`, templateId: src.templateId, parentId: src.parentId ?? null }));
  const book = alive(await db.books.where('albumId').equals(albumId).toArray())[0];
  if (book) await create('books', { albumId: a.id, title: a.title, templateId: book.templateId, pages: book.pages.map((p) => ({ ...p, id: uid(), edited: true, locked: false, t0: '', t1: '', els: p.els.map((e) => (e.type === 'photo' ? { ...e, photoId: null } : { ...e })) })) });
  return a;
}
