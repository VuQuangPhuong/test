import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { pickBest } from '@/core/events';
import { ymd } from '@/core/dates';
import { useLib } from '@/data/lib';
import { canEdit, useRole } from '@/data/cloud';
import { addToAlbum, create, newAlbum } from '@/data/repo';
import { Btn, nf, toast } from '@/ui/kit';
import { Img } from '@/ui/media';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfPhotos, play } from '@/ui/player';
import { useVisiblePhotos } from './Home';

/** "2025" = một năm; "2021-2025" = hành trình nhiều năm. */
export default function YearPage() {
  const { y = '' } = useParams(), nav = useNavigate(), all = useVisiblePhotos(), events = useLib((s) => s.events), edit = canEdit(useRole()), [busy, setBusy] = useState(false);
  const [a, b] = y.includes('-') ? (y.split('-') as [string, string]) : [y, y], multi = a !== b;
  const ps = all.filter((p) => p.takenAt.slice(0, 4) >= a && p.takenAt.slice(0, 4) <= b);
  const years = [...new Set(all.map((p) => p.takenAt.slice(0, 4)).filter(Boolean))].sort(), last = years[years.length - 1] ?? y;
  const days = new Set(ps.map((p) => ymd(p.takenAt))).size, places = [...new Set(ps.map((p) => p.place).filter(Boolean))], evs = events.filter((e) => e.confirmed && e.startAt.slice(0, 4) >= a && e.startAt.slice(0, 4) <= b);
  const units = multi ? years.filter((x) => x >= a && x <= b).map((x) => ({ k: x, t: x, ps: ps.filter((p) => p.takenAt.startsWith(x)) })) : Array.from({ length: 12 }, (_, i) => ({ k: String(i), t: `Tháng ${i + 1}`, ps: ps.filter((p) => Number(p.takenAt.slice(5, 7)) === i + 1) }));
  const title = multi ? `Hành trình ${Number(b) - Number(a) + 1} năm` : `Nhìn lại năm ${y}`;
  const make = async () => { setBusy(true); const n = await create('albums', newAlbum({ title, templateId: multi ? 'legacy' : 'year', startDate: ymd(ps[0]?.takenAt), endDate: ymd(ps[ps.length - 1]?.takenAt), place: '', tags: ['tổng kết'] })); await addToAlbum(n.id, pickBest(ps, multi ? 120 : 80).map((p) => p.id)); toast('Đã dàn xong cuốn tổng kết. Bạn xem lại và chỉnh nhé.'); nav(`/album/${n.id}`); };
  return (
    <div className="wrap page-pad"><div className="flex flex-wrap items-end justify-between gap-5"><h1 className="text-[clamp(2.8rem,8vw,6rem)]">{title}</h1><div className="flex flex-wrap gap-2 pb-3"><Btn icon="play" onClick={() => play(itemsOfPhotos(ps), title)} disabled={!ps.length}>Trình chiếu</Btn>{edit && <Btn kind="fill" icon="book" disabled={!ps.length || busy} onClick={make}>Tạo cuốn tổng kết</Btn>}</div></div>
      <p className="pt-4 text-lg text-soft">{nf(ps.length)} bức ảnh trong {days} ngày{places.length > 0 && `, ở ${places.slice(0, 5).join(', ')}`}.</p>
      <nav className="flex flex-wrap gap-2 py-6" aria-label="Chọn khoảng thời gian">{years.slice().reverse().map((x) => <Link key={x} to={`/nam/${x}`} className={`btn btn-sm ${x === y ? 'btn-fill' : 'btn-line'}`}>{x}</Link>)}{years.length > 1 && [5, 10].map((n) => <Link key={n} to={`/nam/${Number(last) - n + 1}-${last}`} className={`btn btn-sm ${y === `${Number(last) - n + 1}-${last}` ? 'btn-fill' : 'btn-line'}`}>{n} năm</Link>)}</nav>
      {evs.length > 0 && <section className="py-6"><h2 className="pb-3 text-3xl">Những chuyện đáng nhớ</h2><ul className="grid gap-x-10 md:grid-cols-2">{evs.map((e) => <li key={e.id} className="flex justify-between gap-4 border-b border-line py-3"><span>{e.title}</span><span className="flex-none text-soft">{e.startAt.slice(8, 10)}.{e.startAt.slice(5, 7)}{multi && `.${e.startAt.slice(0, 4)}`}</span></li>)}</ul></section>}
      <div className="grid gap-x-6 gap-y-10 py-6 sm:grid-cols-2 lg:grid-cols-3">{units.filter((u) => u.ps.length).map((u) => <section key={u.k}><div className="flex items-baseline justify-between pb-2"><h2 className="text-2xl">{u.t}</h2><span className="text-sm text-soft">{nf(u.ps.length)} ảnh</span></div><div className="grid grid-cols-3 grid-rows-2 gap-1.5" style={{ height: 230 }}>{pickBest(u.ps, 3).map((p, i, l) => <button key={p.id} className={i === 0 ? (l.length === 1 ? 'col-span-3 row-span-2' : 'col-span-2 row-span-2') : l.length === 2 ? 'row-span-2' : ''} onClick={() => openPhoto(p, u.ps)}><Img id={p.id} v="preview" className="h-full w-full object-cover" style={{ borderRadius: 'var(--r)', objectPosition: `${p.focalX * 100}% ${p.focalY * 100}%` }} /></button>)}</div></section>)}</div>
      {!ps.length && <p className="py-16 text-soft">Khoảng thời gian này chưa có ảnh.</p>}</div>
  );
}
