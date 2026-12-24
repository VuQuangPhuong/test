import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '@/core/dates';
import { pickBest } from '@/core/events';
import type { Photo } from '@/core/types';
import { useLib } from '@/data/lib';
import { Btn, Empty } from '@/ui/kit';
import { Img } from '@/ui/media';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfPhotos, play } from '@/ui/player';
import { useVisiblePhotos } from './Home';

/** Danh sách nơi chốn và bản đồ phác theo GPS, không gọi dịch vụ bản đồ bên ngoài để tránh lộ vị trí. */
export default function Places() {
  const photos = useVisiblePhotos(), albums = useLib((s) => s.albums), links = useLib((s) => s.links), m = useLib((s) => s.m);
  const list = useMemo(() => { const g = new Map<string, Map<string, Photo>>(); const add = (k: string | undefined, p: Photo) => { if (!k) return; let x = g.get(k); if (!x) g.set(k, (x = new Map())); x.set(p.id, p); }; photos.forEach((p) => add(p.place, p)); albums.filter((a) => a.place && !a.hidden).forEach((a) => (links.get(a.id) ?? []).forEach((l) => { const p = m.photos.get(l.photoId); if (p && !p.deletedAt) add(a.place, p); })); return [...g].map(([k, v]) => ({ k, ps: [...v.values()].sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1)) })).sort((a, b) => ((a.ps[a.ps.length - 1]?.takenAt ?? '') < (b.ps[b.ps.length - 1]?.takenAt ?? '') ? 1 : -1)); }, [photos, albums, links, m]);
  const pts = useMemo(() => photos.map((p) => ({ p, g: m.photoMeta.get(p.id) })).filter((x) => typeof x.g?.lat === 'number' && typeof x.g?.lng === 'number'), [photos, m]);
  if (!list.length && !pts.length) return <Empty title="Chưa ghi nơi nào">Thêm địa điểm cho album hoặc cho từng ảnh, danh sách những nơi nhà mình đã qua sẽ dài dần ở đây.</Empty>;
  const lat = pts.map((x) => x.g!.lat!), lng = pts.map((x) => x.g!.lng!), a = Math.min(...lat) - 0.3, b = Math.max(...lat) + 0.3, c = Math.min(...lng) - 0.3, d = Math.max(...lng) + 0.3;
  return (
    <div className="wrap page-pad"><h1 className="pb-8 text-[clamp(2.4rem,5.4vw,4.2rem)]">Những nơi nhà mình đã qua</h1>
      {pts.length > 1 && <figure className="pb-12"><svg viewBox="0 0 1000 560" className="w-full" style={{ background: 'var(--alt)', borderRadius: 'var(--r)' }} role="img" aria-label="Vị trí các ảnh có GPS"><polyline fill="none" stroke="var(--thread)" strokeWidth="3" strokeDasharray="10 8" strokeLinecap="round" points={pts.map((x) => `${40 + ((x.g!.lng! - c) / (d - c)) * 920},${520 - ((x.g!.lat! - a) / (b - a)) * 480}`).join(' ')} />{pts.map((x) => <circle key={x.p.id} onClick={() => openPhoto(x.p, pts.map((y) => y.p))} className="cursor-pointer" cx={40 + ((x.g!.lng! - c) / (d - c)) * 920} cy={520 - ((x.g!.lat! - a) / (b - a)) * 480} r="9" fill="var(--accent)" stroke="var(--bg)" strokeWidth="3" />)}</svg><figcaption className="pt-2 text-sm text-soft">Vẽ theo tọa độ trong ảnh ngay trên máy này, không gửi vị trí cho dịch vụ bản đồ nào.</figcaption></figure>}
      <ol>{list.map(({ k, ps }) => { const ys = [...new Set(ps.map((p) => p.takenAt.slice(0, 4)).filter(Boolean))]; return <li key={k} className="grid items-center gap-5 border-t border-line py-7 md:grid-cols-[1fr_1.2fr_auto]"><div><h2 className="text-[clamp(2rem,4.4vw,3.4rem)]">{k}</h2><p className="text-soft">{ps.length} ảnh · {ys.length > 1 ? `các năm ${ys.join(', ')}` : fmtDate(ps[0]!.takenAt, 'month').toLowerCase()}</p>{ys.length > 1 && <Link to="/so-sanh" className="underline underline-offset-4">So sánh qua các năm</Link>}</div><div className="flex gap-2 overflow-hidden">{pickBest(ps, 5).map((p) => <button key={p.id} className="flex-none" onClick={() => openPhoto(p, ps)}><Img id={p.id} v="thumb" className="h-28 w-28 object-cover" style={{ borderRadius: 'var(--r)' }} /></button>)}</div><Btn sm icon="play" onClick={() => play(itemsOfPhotos(ps), k)}>Xem lại</Btn></li>; })}</ol></div>
  );
}
