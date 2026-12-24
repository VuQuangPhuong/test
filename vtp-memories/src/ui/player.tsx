import { create } from 'zustand';
import type { CineItem } from '@/core/playlist';
import { ageOf, albumPhotosNow, useLib } from '@/data/lib';
import type { Photo } from '@/core/types';
import { Cinema, type CineCmd } from '@/cinema/Cinema';

const useP = create<{ items: CineItem[] | null; title?: string; onReady?: (f: (c: CineCmd) => void) => void }>(() => ({ items: null }));
export const play = (items: CineItem[], title?: string) => { useP.setState({ items, title }); };
export const stopPlay = () => useP.setState({ items: null });
export function PlayerHost() { const { items, title } = useP(); return items ? <Cinema items={items} title={title} age={(p) => ageOf(p)} exit={stopPlay} /> : null; }

/** Album ẩn không bao giờ lọt vào trình chiếu chung. */
export const showable = () => useLib.getState().albums.filter((a) => !a.hidden);
export function itemsOfAlbums(ids: string[]): CineItem[] {
  const m = useLib.getState().m.albums, ev = useLib.getState().m.events, told = new Set<string>();
  return ids.flatMap((id) => { const a = m.get(id); return a ? albumPhotosNow(id).map((photo, i): CineItem => { const e = photo.eventId ? ev.get(photo.eventId) : undefined; const first = e?.note && !told.has(e.id); if (first) told.add(e!.id); return { photo, album: a.title, note: i === 0 && a.intro ? a.intro.split('\n')[0] : first ? e!.note : undefined }; }) : []; });
}
export function itemsOfPhotos(ps: Photo[]): CineItem[] {
  const { inAlbums, m } = useLib.getState();
  return ps.filter((p) => { const al = inAlbums.get(p.id) ?? []; return !al.length || al.some((x) => !m.albums.get(x)?.hidden); }).map((photo) => ({ photo, album: (inAlbums.get(photo.id) ?? []).map((x) => m.albums.get(x)).find((a) => a && !a.hidden && !a.deletedAt)?.title }));
}
