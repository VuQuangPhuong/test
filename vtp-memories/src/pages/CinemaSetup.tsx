import { useState } from 'react';
import { CineForm, loadOpts } from '@/cinema/Cinema';
import { buildSlides, type CineItem, type CineOpts, totalSec } from '@/core/playlist';
import { onThisDay } from '@/core/events';
import { todayYmd } from '@/core/dates';
import { albumPhotosNow, coverOf, useLib } from '@/data/lib';
import { Btn, LinkBtn } from '@/ui/kit';
import { Img } from '@/ui/media';
import { itemsOfAlbums, itemsOfPhotos, play } from '@/ui/player';
import { useVisiblePhotos } from './Home';

type Mode = 'all' | 'time' | 'fav' | 'child' | 'year' | 'day' | 'pick';
export default function CinemaSetup() {
  const photos = useVisiblePhotos(), albums = useLib((s) => s.albums).filter((a) => !a.hidden && useLib.getState().links.get(a.id)?.length), child = useLib((s) => s.children[0]);
  const [m, setM] = useState<Mode>('all'), [ids, setIds] = useState<string[]>([]), [o, setO] = useState<CineOpts>(loadOpts);
  const years = [...new Set(photos.map((p) => p.takenAt.slice(0, 4)).filter(Boolean))].sort().reverse(), [year, setYear] = useState(years[0] ?? '');
  const set = (p: Partial<CineOpts>) => setO((x) => { const n = { ...x, ...p }; localStorage.setItem('vtp.cinema', JSON.stringify(n)); return n; });
  const items = (): CineItem[] => {
    switch (m) {
      case 'fav': return itemsOfPhotos(photos.filter((p) => p.favorite));
      case 'year': return itemsOfPhotos(photos.filter((p) => p.takenAt.startsWith(year)));
      case 'day': return itemsOfPhotos(onThisDay(photos, todayYmd()).flatMap((g) => g.photos));
      case 'child': { const a = albums.filter((x) => x.childId); return a.length ? itemsOfAlbums(a.map((x) => x.id)) : itemsOfPhotos(photos.filter((p) => child?.birthDate && p.takenAt >= child.birthDate)); }
      case 'pick': return itemsOfAlbums(ids);
      case 'all': return itemsOfAlbums(albums.map((a) => a.id)).concat(itemsOfPhotos(photos.filter((p) => !useLib.getState().inAlbums.get(p.id)?.length)));
      default: return itemsOfPhotos(photos);
    }
  };
  const list = items(), slides = buildSlides(list, o, true);
  const M: [Mode, string, string][] = [['all', 'Tất cả album', 'Lần lượt từng album'], ['time', 'Theo dòng thời gian', 'Từ ngày xưa đến nay'], ['fav', 'Ảnh yêu thích', 'Những tấm đã thả tim'], ...(child ? [['child', 'Hành trình của con', child.name] as [Mode, string, string]] : []), ['year', 'Kỷ niệm trong năm', 'Chọn một năm'], ['day', 'Ngày này năm xưa', 'Đúng ngày hôm nay'], ['pick', 'Tự chọn album', 'Trộn vài album với nhau']];
  return (
    <div className="wrap page-pad"><h1 className="text-[clamp(2.4rem,5.4vw,4.2rem)]">Cinema Memories</h1><p className="max-w-2xl pb-8 pt-3 text-lg text-soft">Chọn kỷ niệm muốn xem lại. Ảnh trùng giữa các album chỉ hiện một lần.</p>
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr]"><div role="radiogroup" aria-label="Chiếu gì" className="grid content-start">{M.map(([k, t, d]) => <button key={k} role="radio" aria-checked={m === k} onClick={() => setM(k)} className="flex items-baseline justify-between gap-4 border-b border-line py-4 text-left"><span className={`font-display text-[1.7rem] leading-tight ${m === k ? 'underline decoration-[var(--thread)] decoration-[3px] underline-offset-8' : 'opacity-75'}`}>{t}</span><span className="text-soft">{d}</span></button>)}
        {m === 'year' && <select aria-label="Năm" className="input mt-4 !w-40" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>}
        {m === 'pick' && <div className="grid grid-cols-3 gap-3 pt-5 sm:grid-cols-4">{albums.map((a) => { const on = ids.includes(a.id); return <button key={a.id} aria-pressed={on} onClick={() => setIds(on ? ids.filter((x) => x !== a.id) : [...ids, a.id])} className="text-left text-sm"><Img id={coverOf(a)} v="thumb" className="mb-1 aspect-square w-full rounded object-cover" style={{ outline: on ? '4px solid var(--accent)' : undefined, outlineOffset: -4 }} />{a.title}<span className="block text-soft">{albumPhotosNow(a.id).length} ảnh</span></button>; })}</div>}</div>
        <div className="grid content-start gap-6"><CineForm o={o} set={set} total={totalSec(slides)} /><div className="flex flex-wrap gap-3"><Btn kind="fill" icon="play" disabled={!slides.length} onClick={() => play(list)}>Bắt đầu trình chiếu</Btn><LinkBtn to="/ca-nhan/tv" icon="tv">Chiếu lên TV</LinkBtn></div>{!slides.length && <p className="text-soft">Mục này chưa có ảnh nào.</p>}<p className="text-sm text-soft">Phím mũi tên để chuyển ảnh, phím cách để dừng, Esc để thoát. Trên điện thoại: vuốt ngang để chuyển, vuốt xuống để thoát.</p></div></div></div>
  );
}
