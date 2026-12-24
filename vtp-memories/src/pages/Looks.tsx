import { useEffect, useRef, useState } from 'react';
import { setPrefs, type Skin, usePrefs } from '@/ui/prefs';
import { useLib } from '@/data/lib';
import { ratio } from '@/core/types';
import { Btn, Seg } from '@/ui/kit';
import { Shelf } from './Home';
import { Hero } from './Hero';

export const SKINS: { id: Skin; k: string; name: string; why: string }[] = [
  { id: 'luxe', k: 'A', name: 'Luxury Minimalist', why: 'Ảnh chiếm trọn màn hình, chữ mảnh và nét vàng. Hợp với bộ ảnh cưới, ảnh studio. Hơi lạnh với ảnh đời thường chụp bằng điện thoại.' },
  { id: 'warm', k: 'B', name: 'Warm Family Story', why: 'Trang giấy kem khâu vào mép ảnh bằng một đường chỉ. Đọc dễ, ấm, hợp cả ảnh cưới lẫn ảnh con ngủ gật. Đây là phương án đề xuất.' },
  { id: 'scrap', k: 'C', name: 'Creative Scrapbook', why: 'Ảnh dán băng keo trên giấy thủ công, chữ viết tay. Vui, trẻ, hợp album em bé. Dùng lâu dài thì nhiều chi tiết, ảnh lớn kém nổi bật hơn.' },
];
function Frame({ skin, phone }: { skin: Skin; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), photos = useLib((s) => s.photos), albums = useLib((s) => s.albums);
  useEffect(() => { const el = box.current!; const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); return () => o.disconnect(); }, []);
  const W = phone ? 390 : 1280, H = phone ? 780 : 760, s = w / W, fav = photos.filter((p) => p.favorite && p.kind === 'image'), land = fav.filter((p) => ratio(p) > 1.2);
  return <div ref={box} className="relative overflow-hidden border border-line" style={{ aspectRatio: `${W}/${H}`, borderRadius: 10 }}>{w > 0 && <div data-skin={skin} data-theme="light" inert style={{ width: W, height: H, transform: `scale(${s})`, transformOrigin: '0 0', background: 'var(--bg)', color: 'var(--ink)', fontFamily: 'var(--body)', overflow: 'hidden', ['--nav' as string]: '0px' }}><Hero skin={skin} photo={land[0] ?? fav[0] ?? photos[0]} side={fav.slice(1, 3)} h={phone ? '620px' : '640px'} actions={<><Btn kind="fill">Mở cuốn album</Btn><Btn className={skin === 'luxe' ? '!border-white/70' : ''}>Trình chiếu kỷ niệm</Btn></>} /><div className="p-10"><Shelf albums={albums.filter((a) => useLib.getState().links.get(a.id)?.length).slice(0, 5)} /></div></div>}</div>;
}
export default function Looks() {
  const { skin, theme } = usePrefs(), [dev, setDev] = useState<'pc' | 'phone'>('pc');
  return (
    <div className="wrap page-pad"><h1 className="text-[clamp(2.4rem,5.4vw,4.2rem)]">Ba phương án giao diện</h1><p className="max-w-2xl pb-6 pt-3 text-lg text-soft">Xem trước bằng chính ảnh của nhà mình. Đổi lúc nào cũng được, không ảnh hưởng tới album.</p>
      <div className="flex flex-wrap items-center gap-3 pb-10"><Seg label="Thiết bị xem thử" value={dev} set={setDev} options={[['pc', 'Laptop'], ['phone', 'Điện thoại']]} /><Seg label="Độ sáng" value={theme} set={(v) => setPrefs({ theme: v })} options={[['light', 'Sáng'], ['dark', 'Tối'], ['cinema', 'Rạp phim'], ['auto', 'Theo máy']]} /></div>
      <div className={dev === 'phone' ? 'grid gap-10 md:grid-cols-3' : 'grid gap-16'}>{SKINS.map((x) => <section key={x.id} className={dev === 'pc' ? 'grid items-center gap-6 lg:grid-cols-[2fr_1fr]' : 'grid content-start gap-4'}><Frame skin={x.id} phone={dev === 'phone'} /><div><h2 className="text-3xl">Phương án {x.k}<br />{x.name}</h2><p className="py-3 text-soft">{x.why}</p>{skin === x.id ? <p className="font-semibold">Đang dùng</p> : <Btn kind={x.id === 'warm' ? 'fill' : 'line'} onClick={() => setPrefs({ skin: x.id })}>Dùng phương án {x.k}</Btn>}</div></section>)}</div></div>
  );
}
