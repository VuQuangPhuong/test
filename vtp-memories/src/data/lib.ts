import { useMemo } from 'react';
import { create } from 'zustand';
import type { Album, AlbumPhoto, Base, Book, Child, FamilyEvent, Letter, Milestone, Person, Photo } from '@/core/types';
import { ageLabel } from '@/core/age';
import { fmtRange } from '@/core/dates';
import { db, DB_NAME, type Entities, ENTITY_NAMES, type EntityName, mode } from './db';
import { byTime, sortAlbum } from './repo';

/**
 * Thư viện trong bộ nhớ: nạp một lần rồi chỉ cập nhật dòng thay đổi,
 * nên vài chục nghìn ảnh vẫn cuộn mượt mà không đọc lại cả kho.
 */
type Maps = { [K in EntityName]: Map<string, Entities[K]> };
interface Lib { ready: boolean; m: Maps; photos: Photo[]; albums: Album[]; links: Map<string, AlbumPhoto[]>; inAlbums: Map<string, string[]>; events: FamilyEvent[]; children: Child[]; people: Person[]; milestones: Milestone[]; letters: Letter[]; books: Map<string, Book> }
const maps = Object.fromEntries(ENTITY_NAMES.map((t) => [t, new Map()])) as unknown as Maps;
export const useLib = create<Lib>(() => ({ ready: false, m: maps, photos: [], albums: [], links: new Map(), inAlbums: new Map(), events: [], children: [], people: [], milestones: [], letters: [], books: new Map() }));

const live = <T extends Base>(m: Map<string, T>) => [...m.values()].filter((x) => !x.deletedAt);
function derive(ts: Set<EntityName>) {
  const s: Partial<Lib> = {};
  if (ts.has('photos')) s.photos = live(maps.photos).sort(byTime);
  if (ts.has('albums')) s.albums = live(maps.albums).sort((a, b) => a.order - b.order);
  if (ts.has('albumPhotos')) {
    const l = new Map<string, AlbumPhoto[]>(), r = new Map<string, string[]>();
    for (const x of maps.albumPhotos.values()) { if (x.deletedAt) continue; const a = l.get(x.albumId); if (a) a.push(x); else l.set(x.albumId, [x]); const b = r.get(x.photoId); if (b) b.push(x.albumId); else r.set(x.photoId, [x.albumId]); }
    s.links = l; s.inAlbums = r;
  }
  if (ts.has('events')) s.events = live(maps.events).sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
  if (ts.has('children')) s.children = live(maps.children).sort((a, b) => (a.birthDate < b.birthDate ? -1 : 1));
  if (ts.has('people')) s.people = live(maps.people);
  if (ts.has('milestones')) s.milestones = live(maps.milestones).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (ts.has('letters')) s.letters = live(maps.letters).sort((a, b) => (a.writtenAt < b.writtenAt ? -1 : 1));
  if (ts.has('books')) s.books = new Map(live(maps.books).map((b) => [b.albumId, b]));
  if (Object.keys(s).length) useLib.setState(s);
}
const dirty = new Map<EntityName, Set<string>>();
let timer: ReturnType<typeof setTimeout> | null = null;
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DB_NAME[mode]) : null;
/** Xếp hàng tuần tự: ai gọi flush() cũng chắc chắn thấy mọi thay đổi trước đó, kể cả lượt đang chạy dở. */
let chain: Promise<void> = Promise.resolve();
export function flush(tell = true): Promise<void> { return (chain = chain.then(() => flushOnce(tell), () => flushOnce(tell))); }
async function flushOnce(tell: boolean) {
  timer = null;
  const work = [...dirty]; dirty.clear();
  if (!work.length) return;
  for (const [t, ids] of work) {
    const keys = [...ids], rows = (await db.table(t).bulkGet(keys)) as (Base | undefined)[];
    const m = maps[t] as Map<string, Base>;
    rows.forEach((r, i) => { if (r) m.set(keys[i]!, r); else m.delete(keys[i]!); });
  }
  derive(new Set(work.map(([t]) => t)));
  if (tell) bc?.postMessage(work.map(([t, ids]) => [t, [...ids]]));
}
function mark(t: EntityName, id: string) { let s = dirty.get(t); if (!s) dirty.set(t, (s = new Set())); s.add(id); timer ??= setTimeout(() => void flush(), 90); }

let loading: Promise<void> | null = null;
export function loadLib(): Promise<void> {
  loading ??= (async () => {
    for (const t of ENTITY_NAMES) {
      const h = db.table(t);
      h.hook('creating', (pk, obj) => { mark(t, String((obj as Base).id ?? pk)); });
      h.hook('updating', (_m, pk) => { mark(t, String(pk)); });
      h.hook('deleting', (pk) => { mark(t, String(pk)); });
    }
    if (bc) bc.onmessage = (e) => { for (const [t, ids] of e.data as [EntityName, string[]][]) { let s = dirty.get(t); if (!s) dirty.set(t, (s = new Set())); ids.forEach((i) => s!.add(i)); } void flush(false); };
    for (const t of ENTITY_NAMES) { const m = maps[t] as Map<string, Base>; for (const r of (await db.table(t).toArray()) as Base[]) m.set(r.id, r); }
    derive(new Set(ENTITY_NAMES));
    useLib.setState({ ready: true });
  })();
  return loading;
}

/* ---------- Hook cho giao diện ---------- */
export function useAlbumPhotos(id: string | undefined): Photo[] {
  const links = useLib((s) => (id ? s.links.get(id) : undefined)), photos = useLib((s) => s.photos), sort = useLib((s) => (id ? s.m.albums.get(id)?.sortMode : undefined));
  return useMemo(() => { void photos; const l = links ?? []; return sortAlbum({ sortMode: sort ?? 'time' }, l, l.map((x) => maps.photos.get(x.photoId)).filter((p): p is Photo => !!p && !p.deletedAt)); }, [links, photos, sort]);
}
export const albumPhotosNow = (id: string): Photo[] => sortAlbum(maps.albums.get(id), useLib.getState().links.get(id) ?? [], (useLib.getState().links.get(id) ?? []).map((x) => maps.photos.get(x.photoId)).filter((p): p is Photo => !!p && !p.deletedAt));
export function coverOf(a: Album): string | null {
  if (a.coverPhotoId && maps.photos.get(a.coverPhotoId) && !maps.photos.get(a.coverPhotoId)!.deletedAt) return a.coverPhotoId;
  const ps = albumPhotosNow(a.id);
  return (ps.find((p) => p.favorite) ?? ps[0])?.id ?? null;
}
/** Ngày của album: ưu tiên ngày gia đình nhập, sau đó mới lấy theo ảnh. */
export function albumDates(a: Album): string {
  const t = albumPhotosNow(a.id).map((p) => p.takenAt).filter(Boolean).sort();
  return fmtRange(a.startDate || t[0], a.endDate || t[t.length - 1]);
}
export function childOf(a?: Album | null): Child | undefined { const cs = useLib.getState().children; return a?.childId ? cs.find((c) => c.id === a.childId) : undefined; }
export const ageOf = (p: Photo, c?: Child) => { const k = c ?? useLib.getState().children[0]; return k?.birthDate && p.takenAt && !(p.takenGuessed && p.takenSource === 'mtime') ? ageLabel(k.birthDate, p.takenAt, k.nickname || 'Con') : ''; };
