import { useMemo, useState } from 'react';
import type { Photo } from '@/core/types';
import { fmtDate } from '@/core/dates';
import { ageOf, useLib } from '@/data/lib';
import { Btn, Empty, Seg, Sheet } from '@/ui/kit';
import { Img } from '@/ui/media';
import { useVisiblePhotos } from './Home';

export default function Compare() {
  const photos = useVisiblePhotos(), albums = useLib((s) => s.albums), links = useLib((s) => s.links), m = useLib((s) => s.m.photos);
  const childPs = useMemo(() => albums.filter((a) => a.childId).flatMap((a) => (links.get(a.id) ?? []).map((l) => m.get(l.photoId))).filter((p): p is Photo => !!p && !p.deletedAt && !!p.takenAt).sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1)), [albums, links, m]);
  const places = useMemo(() => { const g = new Map<string, Set<string>>(); photos.forEach((p) => { if (p.place && p.takenAt) (g.get(p.place) ?? g.set(p.place, new Set()).get(p.place)!).add(p.takenAt.slice(0, 4)); }); return [...g].filter(([, y]) => y.size > 1).map(([p]) => p); }, [photos]);
  const base = childPs.length > 1 ? childPs : photos.filter((p) => p.takenAt);
  const [a, setA] = useState<string>(), [b, setB] = useState<string>(), [pick, setPick] = useState<'a' | 'b' | null>(null), [v, setV] = useState<'side' | 'slide'>('side'), [x, setX] = useState(50), [src, setSrc] = useState('all');
  const A = m.get(a ?? '') ?? base[0], B = m.get(b ?? '') ?? base[base.length - 1];
  if (!A || !B || base.length < 2) return <Empty title="Cần ít nhất hai bức ảnh có ngày chụp">Khi có ảnh ở hai thời điểm khác nhau, bạn sẽ thấy chúng cạnh nhau ở đây.</Empty>;
  const lab = (p: Photo) => <div className="pt-3 text-center"><p className="font-display text-2xl">{fmtDate(p.takenAt, 'long')}</p><p className="text-soft">{[ageOf(p), p.place].filter(Boolean).join('  ·  ')}</p></div>;
  const years = Math.abs(Number(B.takenAt.slice(0, 4)) - Number(A.takenAt.slice(0, 4)));
  const pool = src === 'child' ? childPs : src === 'all' ? photos : photos.filter((p) => p.place === src);
  return (
    <div className="wrap page-pad"><h1 className="text-[clamp(2.4rem,5.4vw,4.2rem)]">Trước đây và bây giờ</h1><p className="pb-6 pt-2 text-lg text-soft">{years > 0 ? `Hai bức ảnh cách nhau ${years} năm.` : 'Hai thời điểm, cùng một câu chuyện.'}</p>
      <div className="flex flex-wrap items-center gap-3 pb-6"><Seg label="Cách so sánh" value={v} set={setV} options={[['side', 'Đặt cạnh nhau'], ['slide', 'Kéo để so']]} /><Btn sm onClick={() => setPick('a')}>Đổi ảnh trước</Btn><Btn sm onClick={() => setPick('b')}>Đổi ảnh sau</Btn></div>
      {v === 'side' ? <div className="grid gap-4 sm:grid-cols-2">{[A, B].map((p, i) => <button key={p.id + i} onClick={() => setPick(i ? 'b' : 'a')}><Img id={p.id} v="fhd" className="aspect-[4/5] w-full object-cover" style={{ borderRadius: 'var(--r)', objectPosition: `${p.focalX * 100}% ${p.focalY * 100}%` }} />{lab(p)}</button>)}</div>
        : <div className="mx-auto max-w-2xl"><div className="relative aspect-[4/5] overflow-hidden" style={{ borderRadius: 'var(--r)' }}><Img id={B.id} v="fhd" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}><Img id={A.id} v="fhd" className="h-full w-full object-cover" /></div><div className="thread-v absolute inset-y-0" style={{ left: `${x}%` }} /><input aria-label="Kéo để so sánh hai ảnh" type="range" value={x} onChange={(e) => setX(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" /></div><div className="grid grid-cols-2">{lab(A)}{lab(B)}</div></div>}
      {pick && <Sheet open wide close={() => setPick(null)} title={pick === 'a' ? 'Chọn ảnh trước' : 'Chọn ảnh sau'}><select aria-label="Lấy ảnh từ" className="input mb-4" value={src} onChange={(e) => setSrc(e.target.value)}><option value="all">Tất cả ảnh</option>{childPs.length > 0 && <option value="child">Ảnh của con</option>}{places.map((p) => <option key={p} value={p}>Cùng ở {p}, nhiều năm</option>)}</select><div className="grid max-h-[60vh] grid-cols-4 gap-2 overflow-auto sm:grid-cols-6">{pool.slice(0, 600).map((p) => <button key={p.id} onClick={() => { if (pick === 'a') setA(p.id); else setB(p.id); setPick(null); }} className="text-left text-xs"><Img id={p.id} v="thumb" className="aspect-square w-full rounded object-cover" />{fmtDate(p.takenAt)}</button>)}</div></Sheet>}</div>
  );
}
