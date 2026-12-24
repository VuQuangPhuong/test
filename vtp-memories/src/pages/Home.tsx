import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Album, Photo } from '@/core/types';
import { ratio } from '@/core/types';
import { fmtDate, todayYmd, ymd } from '@/core/dates';
import { onThisDay, pickBest } from '@/core/events';
import { ageOf, albumDates, albumPhotosNow, useLib } from '@/data/lib';
import { canEdit, useRole } from '@/data/cloud';
import { coverPageOf } from '@/data/books';
import { Btn, LinkBtn, nf } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { Img } from '@/ui/media';
import { FitPage } from '@/ui/PageView';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfAlbums, itemsOfPhotos, play, showable } from '@/ui/player';
import { usePrefs } from '@/ui/prefs';
import { Hero } from './Hero';

const dayNo = (s: string) => Math.floor(Date.parse(s) / 864e5);
export function useVisiblePhotos(): Photo[] {
  const photos = useLib((s) => s.photos), inAlbums = useLib((s) => s.inAlbums), albums = useLib((s) => s.albums);
  return useMemo(() => { const hid = new Set(albums.filter((a) => a.hidden).map((a) => a.id)); return hid.size ? photos.filter((p) => { const x = inAlbums.get(p.id) ?? []; return !x.length || x.some((i) => !hid.has(i)); }) : photos; }, [photos, inAlbums, albums]);
}
export const agoText = (n: number) => (n === 1 ? 'Một năm trước' : `${n} năm trước`);

export function Home() {
  const photos = useVisiblePhotos(), albums = useLib((s) => s.albums), children = useLib((s) => s.children), role = useRole(), nav = useNavigate();
  const { skin, heroPins } = usePrefs(), today = todayYmd();
  const show = albums.filter((a) => !a.hidden);
  const favs = useMemo(() => photos.filter((p) => p.favorite && p.kind === 'image'), [photos]);
  // Ảnh bìa trang chủ đổi mỗi ngày trong số ảnh yêu thích do chủ chọn.
  const pool = useMemo(() => { const pins = photos.filter((p) => heroPins.includes(p.id)); if (pins.length) return pins; const land = favs.filter((p) => ratio(p) > 1.2); return land.length ? land : favs.length ? favs : photos.filter((p) => p.kind === 'image').slice(-1); }, [photos, favs, heroPins]);
  const hero = pool[dayNo(today) % Math.max(1, pool.length)];
  const past = useMemo(() => onThisDay(photos, today).map((g) => ({ ...g, photos: [...g.photos].sort((a, b) => Number(b.favorite) - Number(a.favorite)) })), [photos, today]);
  const latest = useMemo(() => photos.filter((p) => p.takenAt && ymd(p.takenAt) <= today).slice(-14).reverse(), [photos, today]);
  const memory = favs.length ? favs[(dayNo(today) * 7) % favs.length] : photos[(dayNo(today) * 7) % Math.max(1, photos.length)];
  const child = children[0], childAlbum = show.find((a) => a.childId === child?.id && child);
  const trips = show.filter((a) => a.place || a.tags.includes('du lịch')).filter((a) => (useLib.getState().links.get(a.id)?.length ?? 0) > 0).slice(-4).reverse();
  const big = show.filter((a) => a.tags.includes('đại gia đình'));
  const years = useMemo(() => { const m = new Map<string, Photo[]>(); for (const p of photos) if (p.takenAt) { const y = p.takenAt.slice(0, 4); const a = m.get(y); if (a) a.push(p); else m.set(y, [p]); } return [...m].sort((a, b) => (a[0] < b[0] ? 1 : -1)); }, [photos]);
  const loved = show.filter((a) => a.favorite);
  const full = (a: Album) => (useLib.getState().links.get(a.id)?.length ?? 0) > 0, enough = loved.filter(full).length >= 4;
  const shelf = [...loved, ...(enough ? [] : show.filter((a) => !a.favorite))].filter(full).slice(0, 5);
  const first = childAlbum ?? shelf[0] ?? show[0];
  const playAll = () => play(itemsOfPhotos(photos), 'Tất cả kỷ niệm');
  const review = years.find(([y]) => y < today.slice(0, 4)) ?? years[0];

  if (!photos.length) return (
    <div className="wrap grid min-h-[86dvh] content-center justify-items-start gap-6 pt-20"><hr className="thread stitch w-40" /><h1 className="max-w-3xl text-[clamp(2.8rem,7vw,5.4rem)] italic">Cuốn album đang chờ bức ảnh đầu tiên</h1><p className="max-w-xl text-lg text-soft">Chọn vài tấm trong điện thoại hoặc kéo cả thư mục ảnh vào. Ngày chụp, thứ tự và bố cục sẽ được sắp sẵn cho bạn xem lại.</p>{canEdit(role) && <LinkBtn to="/them" kind="fill" icon="plus">Thêm ảnh</LinkBtn>}</div>
  );
  return (
    <div className="pb-24">
      <Hero skin={skin} photo={hero} side={favs.filter((p) => p.id !== hero?.id).slice(0, 2)} actions={<><Btn kind="fill" icon="book" onClick={() => nav(first ? `/album/${first.id}` : '/album')}>Mở cuốn album</Btn><Btn className={skin === 'luxe' ? '!border-white/70' : ''} icon="play" onClick={() => play(itemsOfPhotos(favs.length > 2 ? favs : photos), 'Kỷ niệm')}>Trình chiếu kỷ niệm</Btn></>} />

      {past.length > 0 ? (
        <section className="wrap grid items-center gap-8 py-16 md:grid-cols-[1.3fr_1fr] md:gap-14" aria-label="Ngày này năm xưa">
          <button className="relative block" onClick={() => openPhoto(past[0]!.photos[0]!, past[0]!.photos)}><Img id={past[0]!.photos[0]!.id} v="fhd" className="w-full object-cover" style={{ aspectRatio: String(Math.max(0.95, ratio(past[0]!.photos[0]!))), borderRadius: 'var(--r)', objectPosition: `${past[0]!.photos[0]!.focalX * 100}% ${past[0]!.photos[0]!.focalY * 100}%` }} /></button>
          <div><h2 className="text-[clamp(2.2rem,4.6vw,3.6rem)]">Ngày này năm xưa</h2><p className="pt-3 text-lg">{agoText(past[0]!.ago)}, {fmtDate(past[0]!.photos[0]!.takenAt, 'full').toLowerCase()}.</p>{ageOf(past[0]!.photos[0]!) && <p className="text-soft">{ageOf(past[0]!.photos[0]!)}.</p>}
            <div className="mt-6 flex gap-3 overflow-x-auto noscroll">{past.flatMap((g) => g.photos.map((p) => ({ p, g }))).slice(1, 7).map(({ p, g }) => <button key={p.id} onClick={() => openPhoto(p, g.photos)} className="flex-none text-left"><Img id={p.id} v="thumb" className="h-24 w-24 object-cover" style={{ borderRadius: 'var(--r)' }} /><span className="text-sm text-soft">{g.year}</span></button>)}</div>
            <Btn className="mt-6" icon="play" onClick={() => play(itemsOfPhotos(past.flatMap((g) => g.photos)), 'Ngày này năm xưa')}>Xem lại ngày này</Btn></div>
        </section>
      ) : memory && (
        <section className="wrap grid items-center gap-8 py-16 md:grid-cols-[1fr_1.3fr] md:gap-14"><div className="order-2 md:order-1"><h2 className="text-[clamp(2.2rem,4.6vw,3.6rem)]">Kỷ niệm hôm nay</h2><p className="pt-3 text-lg">{memory.caption || fmtDate(memory.takenAt, 'full')}</p><p className="text-soft">{[memory.place, ageOf(memory)].filter(Boolean).join('  ·  ')}</p></div><button className="order-1 md:order-2" onClick={() => openPhoto(memory, [memory])}><Img id={memory.id} v="fhd" className="w-full object-cover" style={{ aspectRatio: String(Math.max(0.95, ratio(memory))), borderRadius: 'var(--r)' }} /></button></section>
      )}

      <Strip title="Khoảnh khắc mới nhất" to="/dong-thoi-gian" more="Xem dòng thời gian"><div className="flex gap-3 overflow-x-auto noscroll px-[max(clamp(18px,4vw,48px),calc((100vw-1240px)/2+48px))]">{latest.map((p) => <button key={p.id} onClick={() => openPhoto(p, latest)} className="group flex-none text-left"><div className="overflow-hidden" style={{ borderRadius: 'var(--r)' }}><Img id={p.id} v="preview" className="h-[clamp(200px,34vh,320px)] w-auto object-cover transition-transform duration-500 group-hover:scale-[1.02]" style={{ aspectRatio: String(ratio(p)) }} /></div><span className="block pt-2 text-sm text-soft">{fmtDate(p.takenAt)}</span></button>)}</div></Strip>

      <section className="wrap py-16"><Head title={enough ? 'Những album yêu thích' : 'Kệ sách của nhà mình'} to="/album" more="Tất cả album" /><Shelf albums={shelf} /></section>

      {child && <ChildThread name={child.nickname || child.name} photos={childAlbum ? albumPhotosNow(childAlbum.id).filter((p) => p.takenAt >= child.birthDate) : []} />}

      {trips.length > 0 && <section className="wrap py-16"><Head title="Những chuyến đi của gia đình" to="/noi-da-qua" more="Những nơi đã qua" /><div className="grid gap-5 md:grid-cols-12">{trips.map((a, i) => { const ps = albumPhotosNow(a.id), c = ps.find((p) => p.favorite && ratio(p) > 1) ?? ps[0]!; return <Link key={a.id} to={`/album/${a.id}`} className={`group relative block overflow-hidden ${i % 3 === 0 ? 'md:col-span-8' : 'md:col-span-4'}`} style={{ borderRadius: 'var(--r)' }}><Img id={c.id} v="fhd" className="h-[clamp(260px,44vh,430px)] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" style={{ objectPosition: `${c.focalX * 100}% ${c.focalY * 100}%` }} /><div className="hero-cap absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/60 to-transparent p-6 text-[#FFFDF9]"><span className="font-display text-[clamp(2rem,4vw,3.2rem)] leading-none">{a.place || a.title}</span><span className="pt-2 opacity-90">{a.place ? a.title : ''}{a.place && ' · '}{albumDates(a)}</span></div></Link>; })}</div></section>}

      {big.length > 0 && <section className="wrap py-16"><Head title="Đại gia đình" to="/album" more="" /><div className={`grid gap-x-8 gap-y-6 ${big.length > 1 ? 'sm:grid-cols-2' : ''} ${big.length > 2 ? 'lg:grid-cols-3' : ''}`}>{big.map((a) => <Link key={a.id} to={`/album/${a.id}`} className="group"><MiniWall photos={albumPhotosNow(a.id)} /><h3 className="pt-3 text-2xl group-hover:underline group-hover:underline-offset-4">{a.title}</h3></Link>)}</div></section>}

      <section className="py-16" style={{ background: 'var(--alt)' }}><div className="wrap"><Head title="Dòng thời gian" to="/dong-thoi-gian" more="Mở dòng thời gian" /><ol className="relative">{years.slice(0, 6).map(([y, ps]) => <li key={y}><Link to={`/dong-thoi-gian?nam=${y}`} className="group grid grid-cols-[auto_1fr_auto] items-center gap-5 py-3"><span className="font-display text-[clamp(2.4rem,6vw,4.4rem)] leading-none">{y}</span><hr className="thread opacity-60 transition-opacity group-hover:opacity-100" /><span className="flex items-center gap-4"><span className="hidden -space-x-4 sm:flex">{pickBest(ps, 4).map((p) => <Img key={p.id} id={p.id} v="thumb" className="h-14 w-14 rounded-full border-[3px] border-[var(--alt)] object-cover" />)}</span><span className="w-20 text-right text-soft">{nf(ps.length)} ảnh</span></span></Link></li>)}</ol></div></section>

      {favs.length > 2 && <section className="wrap py-16"><Head title="Những bức ảnh đáng nhớ" to="/tim?yeu-thich=1" more="Tất cả ảnh yêu thích" /><div className="columns-2 gap-3 md:columns-3 lg:columns-4">{favs.slice(-12).reverse().map((p) => <button key={p.id} onClick={() => openPhoto(p, favs)} className="mb-3 block w-full"><Img id={p.id} v="preview" className="w-full" style={{ aspectRatio: String(ratio(p)), borderRadius: 'var(--r)' }} /></button>)}</div></section>}

      {review && review[1].length >= 4 && <section className="wrap py-16"><div className="grid items-center gap-8 md:grid-cols-[1fr_1.4fr]"><div><h2 className="text-[clamp(2.2rem,4.6vw,3.6rem)]">Nhìn lại năm {review[0]}</h2><p className="py-4 text-lg text-soft">{nf(review[1].length)} bức ảnh trong {new Set(review[1].map((p) => ymd(p.takenAt))).size} ngày. Ứng dụng có thể dàn sẵn thành một cuốn tổng kết.</p><LinkBtn to={`/nam/${review[0]}`} icon="book">Mở trang tổng kết</LinkBtn></div><div className="grid grid-cols-4 gap-2">{pickBest(review[1], 8).map((p) => <Img key={p.id} id={p.id} v="thumb" className="aspect-square w-full object-cover" style={{ borderRadius: 'var(--r)' }} />)}</div></div></section>}

      <section className="relative overflow-hidden bg-[#14100D] text-[#F5EDE3]"><Img id={favs[favs.length - 1]?.id ?? hero?.id} v="fhd" className="absolute inset-0 h-full w-full object-cover opacity-45" /><div className="wrap relative grid min-h-[70vh] content-center justify-items-center gap-6 py-20 text-center"><h2 className="max-w-3xl text-[clamp(2.4rem,6vw,4.8rem)]">Trình chiếu tất cả kỷ niệm</h2><p className="text-lg opacity-90">{nf(photos.length)} bức ảnh, từ {years[years.length - 1]?.[0]} đến {years[0]?.[0]}.</p><div className="flex flex-wrap justify-center gap-3"><button className="btn bg-[#F5EDE3] text-[#292724]" onClick={playAll}><Icon n="play" fill />Bắt đầu xem</button><LinkBtn to="/trinh-chieu" className="!border-white/60">Chọn cách chiếu</LinkBtn></div></div></section>
    </div>
  );
}
function Head({ title, to, more }: { title: string; to: string; more: string }) { return <div className="flex flex-wrap items-end justify-between gap-3 pb-7"><h2 className="text-[clamp(2rem,4.2vw,3.2rem)]">{title}</h2>{more && <Link to={to} className="underline decoration-[var(--thread)] decoration-2 underline-offset-8">{more}</Link>}</div>; }
function Strip({ title, to, more, children }: { title: string; to: string; more: string; children: ReactNode }) { return <section className="py-12"><div className="wrap"><Head title={title} to={to} more={more} /></div>{children}</section>; }
export function Shelf({ albums }: { albums: Album[] }) {
  return <div className="shelf flex items-end gap-[clamp(14px,2.4vw,30px)] overflow-x-auto noscroll px-4 pt-4">{albums.map((a, i) => <Link key={a.id} to={`/album/${a.id}`} aria-label={a.title} className="block flex-none" style={{ width: `clamp(150px, ${[19, 17, 20, 16.5, 18][i % 5]}vw, ${[240, 214, 250, 206, 226][i % 5]}px)` }}><div className="spine shadow-book overflow-hidden rounded-r-[4px]"><FitPage page={coverPageOf(a)} /></div></Link>)}</div>;
}
export function MiniWall({ photos }: { photos: Photo[] }) { const p = pickBest(photos, 3); return <div className="grid h-[clamp(220px,30vw,380px)] grid-cols-3 grid-rows-2 gap-1.5 overflow-hidden" style={{ borderRadius: 'var(--r)' }}>{p.map((x, i) => <Img key={x.id} id={x.id} v="preview" className={`h-full w-full object-cover ${i === 0 ? (p.length === 1 ? 'col-span-3 row-span-2' : 'col-span-2 row-span-2') : p.length === 2 ? 'row-span-2' : ''}`} style={{ objectPosition: `${x.focalX * 100}% ${x.focalY * 100}%` }} />)}</div>; }
function ChildThread({ name, photos }: { name: string; photos: Photo[] }) {
  const p = pickBest(photos, 6);
  return (
    <section className="py-16" style={{ background: 'var(--alt)' }}><div className="wrap"><Head title={`${name} khôn lớn`} to="/con" more="Mở hành trình của con" />
      {p.length ? <div className="relative flex items-center gap-[clamp(18px,3vw,40px)] overflow-x-auto noscroll py-2"><hr className="thread absolute inset-x-0 top-[calc(50%-20px)] min-w-full" />{p.map((x, i) => <button key={x.id} onClick={() => openPhoto(x, photos)} className="relative grid flex-none justify-items-center gap-3"><span className="grid place-items-center" style={{ height: 230 }}><Img id={x.id} v="preview" className="rounded-full border-[6px] border-[var(--alt)] object-cover" style={{ width: 104 + i * 25, height: 104 + i * 25, objectPosition: `${x.focalX * 100}% ${x.focalY * 100}%` }} /></span><span className="max-w-[170px] text-center text-sm">{ageOf(x)}</span></button>)}</div> : <p className="text-soft">Khi có ảnh của con, tuổi trong từng bức sẽ được tính theo lịch và nối dài ở đây.</p>}
    </div></section>
  );
}
export { itemsOfAlbums, showable };
