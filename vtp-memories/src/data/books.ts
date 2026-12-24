import type { Album, Book, BookPage } from '@/core/types';
import { buildBook, coverPage, refreshBook, type BookInput, photoIdsOf } from '@/core/book';
import { create, patch } from './repo';
import { albumPhotosNow, childOf, coverOf, useLib } from './lib';

export function bookInput(a: Album, templateId = a.templateId): BookInput {
  const s = useLib.getState(), child = childOf(a);
  return {
    title: a.title, place: a.place, names: a.participants, startDate: a.startDate, endDate: a.endDate, intro: a.intro || a.description, journal: a.journal, outro: a.outro, coverPhotoId: a.coverPhotoId, templateId,
    photos: albumPhotosNow(a.id), events: s.events.map((e) => ({ id: e.id, title: e.title, confirmed: e.confirmed, place: e.place, note: e.note, startAt: e.startAt })),
    child: child?.birthDate ? { name: child.name, birthDate: child.birthDate } : null,
  };
}
/** Sách tự dàn được nhớ tạm theo nội dung, chỉ dàn lại khi có gì đó đổi. */
const memo = new Map<string, { sig: string; pages: BookPage[] }>();
const sigOf = (i: BookInput) => JSON.stringify([i.title, i.place, i.names, i.startDate, i.endDate, i.intro, i.journal, i.outro, i.coverPhotoId, i.templateId, i.child, i.photos.map((p) => [p.id, p.takenAt, p.favorite, p.focalX, p.focalY, p.caption, p.eventId, p.place])]);
export function pagesOf(a: Album): BookPage[] {
  const i = bookInput(a), saved = useLib.getState().books.get(a.id);
  const sig = sigOf(i) + (saved?.updatedAt ?? '');
  const hit = memo.get(a.id);
  if (hit?.sig === sig) return hit.pages;
  let pages: BookPage[];
  if (!saved) pages = buildBook(i);
  else {
    // Sách đã chỉnh tay: chỉ dàn lại phần chưa đụng tới, khi có ảnh thêm/bớt.
    const have = new Set(saved.pages.flatMap(photoIdsOf)), now = new Set(i.photos.filter((p) => p.kind === 'image').map((p) => p.id));
    const added = [...now].some((x) => !have.has(x)), gone = [...have].filter((x) => !now.has(x));
    pages = added || gone.length ? refreshBook(saved.pages, i) : saved.pages;
    if (gone.length) { const g = new Set(gone); pages = pages.map((p) => (photoIdsOf(p).some((x) => g.has(x)) ? { ...p, els: p.els.map((e) => (e.type === 'photo' && e.photoId && g.has(e.photoId) ? { ...e, photoId: null } : e)) } : p)); }
  }
  memo.set(a.id, { sig, pages });
  return pages;
}
export async function saveBook(a: Album, pages: BookPage[], templateId = a.templateId): Promise<void> {
  const saved: Book | undefined = useLib.getState().books.get(a.id);
  if (saved) await patch('books', saved.id, { pages, templateId, title: a.title });
  else await create('books', { albumId: a.id, title: a.title, templateId, pages });
}
const covers = new Map<string, { sig: string; page: BookPage }>();
export function coverPageOf(a: Album): BookPage {
  const saved = useLib.getState().books.get(a.id)?.pages[0];
  if (saved?.edited) return saved;
  const i = bookInput(a), sig = JSON.stringify([i.title, i.place, i.templateId, i.coverPhotoId, i.photos.length, i.photos[0]?.id, coverOf(a), i.startDate, i.endDate]);
  const h = covers.get(a.id);
  if (h?.sig === sig) return h.page;
  const page = coverPage(i); covers.set(a.id, { sig, page });
  return page;
}
