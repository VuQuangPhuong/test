import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLib } from '@/data/lib';
import { fmtDate } from '@/core/dates';
import { Btn } from '@/ui/kit';
import { Gallery } from '@/ui/Gallery';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfPhotos, play } from '@/ui/player';
import { useVisiblePhotos } from './Home';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
/** Hiểu "2024", "5/2024", "tháng 5", "20/2/2025", không phân biệt có dấu hay không dấu. */
export function dateQuery(q: string): ((d: string) => boolean) | null {
  const n = norm(q).trim(); let m;
  if ((m = n.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) { const k = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`; return (d) => d.startsWith(k); }
  if ((m = n.match(/^(?:thang )?(\d{1,2})[/.-](\d{4})$/)) || (m = n.match(/^thang (\d{1,2}) (?:nam )?(\d{4})$/))) { const k = `${m[2]}-${m[1]!.padStart(2, '0')}`; return (d) => d.startsWith(k); }
  if ((m = n.match(/^thang (\d{1,2})$/))) { const k = m[1]!.padStart(2, '0'); return (d) => d.slice(5, 7) === k; }
  if ((m = n.match(/^(?:nam )?(\d{4})$/))) { const k = m[1]!; return (d) => d.startsWith(k); }
  if ((m = n.match(/^(\d{1,2})[/.-](\d{1,2})$/))) { const k = `${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`; return (d) => d.slice(5, 10) === k; }
  return null;
}
export default function Search() {
  const [q, setQ] = useSearchParams(), t = q.get('q') ?? '', fav = q.get('yeu-thich') === '1';
  const photos = useVisiblePhotos(), albums = useLib((s) => s.albums), events = useLib((s) => s.events), letters = useLib((s) => s.letters), people = useLib((s) => s.people), inAlbums = useLib((s) => s.inAlbums), m = useLib((s) => s.m);
  const r = useMemo(() => {
    const words = norm(t).split(/\s+/).filter(Boolean), dq = dateQuery(t), hit = (s: string) => { const x = norm(s); return words.every((w) => x.includes(w)); };
    const base = fav ? photos.filter((p) => p.favorite) : photos;
    if (!words.length) return { photos: fav ? base : [], albums: [], notes: [] };
    return {
      photos: base.filter((p) => (dq ? dq(p.takenAt) : hit([p.caption, p.place, p.tags.join(' '), p.peopleIds.map((x) => people.find((y) => y.id === x)?.name).join(' '), p.eventId ? m.events.get(p.eventId)?.title : '', (inAlbums.get(p.id) ?? []).map((a) => m.albums.get(a)?.title).join(' '), m.photoMeta.get(p.id)?.fileName].join(' ')))),
      albums: albums.filter((a) => !a.hidden && hit([a.title, a.place, a.participants, a.tags.join(' ')].join(' '))),
      notes: [...albums.filter((a) => !a.hidden).flatMap((a) => [a.intro, a.journal, a.outro].filter((x): x is string => !!x && hit(x)).map((x) => ({ to: `/album/${a.id}?xem=chuyen`, head: a.title, x }))), ...events.filter((e) => e.note && hit(e.note)).map((e) => ({ to: `/dong-thoi-gian?theo=event`, head: `${e.title}, ${fmtDate(e.startAt)}`, x: e.note! })), ...letters.filter((l) => hit(l.title + ' ' + l.body)).map((l) => ({ to: '/con', head: `Thư: ${l.title}`, x: l.body }))],
    };
  }, [t, fav, photos, albums, events, letters, people, inAlbums, m]);
  return (
    <div className="wrap page-pad"><h1 className="pb-5 text-[clamp(2.4rem,5.4vw,4.2rem)]">Tìm kỷ niệm</h1><input autoFocus type="search" aria-label="Tìm kiếm" className="input !min-h-14 max-w-2xl text-lg" placeholder="Đà Lạt, tháng 5/2024, sinh nhật, tên người…" value={t} onChange={(e) => setQ((x) => { if (e.target.value) x.set('q', e.target.value); else x.delete('q'); return x; }, { replace: true })} />
      <label className="flex w-fit items-center gap-3 py-4"><input type="checkbox" className="h-5 w-5" checked={fav} onChange={(e) => setQ((x) => { if (e.target.checked) x.set('yeu-thich', '1'); else x.delete('yeu-thich'); return x; }, { replace: true })} />Chỉ ảnh yêu thích</label>
      {r.albums.length > 0 && <section className="pb-8"><h2 className="pb-3 text-2xl">Album</h2><div className="flex flex-wrap gap-3">{r.albums.map((a) => <Link key={a.id} className="btn btn-line" to={`/album/${a.id}`}>{a.title}</Link>)}</div></section>}
      {r.notes.length > 0 && <section className="grid gap-4 pb-8"><h2 className="text-2xl">Trong nhật ký</h2>{r.notes.slice(0, 20).map((n, i) => <Link key={i} to={n.to} className="block border-l-[3px] border-[var(--thread)] pl-4"><b className="font-semibold">{n.head}</b><p className="line-clamp-2 text-soft">{n.x}</p></Link>)}</section>}
      {r.photos.length > 0 && <section><div className="flex items-center justify-between pb-3"><h2 className="text-2xl">{r.photos.length} ảnh</h2><Btn sm icon="play" onClick={() => play(itemsOfPhotos(r.photos))}>Trình chiếu</Btn></div><Gallery photos={r.photos} open={(p) => openPhoto(p, r.photos)} /></section>}
      {t && !r.photos.length && !r.albums.length && !r.notes.length && <p className="py-12 text-soft">Không thấy kỷ niệm nào khớp. Thử gõ ngắn hơn, hoặc tìm theo năm.</p>}</div>
  );
}
