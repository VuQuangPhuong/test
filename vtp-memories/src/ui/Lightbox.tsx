import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { create } from 'zustand';
import type { Photo } from '@/core/types';
import { ratio } from '@/core/types';
import { fmtDate, SOURCE_LABEL } from '@/core/dates';
import { ageOf, useLib } from '@/data/lib';
import { patch, restore, trash } from '@/data/repo';
import { mediaBlob } from '@/data/files';
import { canEdit, useRole } from '@/data/cloud';
import { ask, Btn, download, Field, fmtBytes, IconBtn, toast } from './kit';
import { useMedia } from './media';
import { itemsOfPhotos, play } from './player';

const useBox = create<{ list: Photo[]; i: number } | { list: null; i: 0 }>(() => ({ list: null, i: 0 }));
export const openPhoto = (p: Photo, list: Photo[]) => useBox.setState({ list, i: Math.max(0, list.findIndex((x) => x.id === p.id)) });
const close = () => useBox.setState({ list: null, i: 0 });

export function LightboxHost() {
  const { list, i } = useBox();
  const live = useLib((s) => (list ? s.m.photos.get(list[i]?.id ?? '') : undefined)), all = useLib((s) => s.photos);
  void all;
  const p = live ?? list?.[i];
  return list && p ? <Box key="box" p={p} i={i} n={list.length} list={list} /> : null;
}
function Box({ p, i, n, list }: { p: Photo; i: number; n: number; list: Photo[] }) {
  const edit = canEdit(useRole());
  const [info, setInfo] = useState(false), [zoom, setZoom] = useState(1), [pan, setPan] = useState({ x: 0, y: 0 }), [pick, setPick] = useState(false);
  const url = useMedia(p.id, zoom > 1.2 ? 'uhd' : 'fhd'), small = useMedia(p.id, 'thumb'), video = useMedia(p.kind === 'video' ? p.id : null, 'original');
  const go = useCallback((d: number) => { setZoom(1); setPan({ x: 0, y: 0 }); useBox.setState((s) => (s.list ? { list: s.list, i: (s.i + d + s.list.length) % s.list.length } : s)); }, []);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,textarea,select,dialog')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') close(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [go]);
  const pts = useRef(new Map<number, { x: number; y: number }>()), st = useRef<{ d: number; z: number; x: number; y: number; px: number; py: number; t: number } | null>(null);
  const dist = () => { const [a, b] = [...pts.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e: React.PointerEvent) => { if (pick) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); st.current = { d: dist(), z: zoom, x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, t: Date.now() }; };
  const move = (e: React.PointerEvent) => { if (!pts.current.has(e.pointerId) || !st.current) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.current.size === 2 && st.current.d) setZoom(Math.max(1, Math.min(6, (st.current.z * dist()) / st.current.d))); else if (zoom > 1) setPan({ x: st.current.px + e.clientX - st.current.x, y: st.current.py + e.clientY - st.current.y }); };
  const up = (e: React.PointerEvent) => { const s = st.current; pts.current.delete(e.pointerId); if (s && zoom === 1 && !s.d) { const dx = e.clientX - s.x, dy = e.clientY - s.y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1); else if (dy > 110) close(); } if (!pts.current.size) st.current = null; };
  const age = ageOf(p);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal aria-label="Xem ảnh" className="fixed inset-0 z-[70] flex bg-[#14100D] text-[#F5EDE3] outline-none" style={{ ['--soft' as string]: '#B7A596', ['--line' as string]: '#40362F', ['--paper' as string]: '#221C18', ['--ink' as string]: '#F1E6DA' }}>
      <div className="relative min-w-0 flex-1 overflow-hidden" style={{ touchAction: 'none', cursor: pick ? 'crosshair' : undefined }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => setZoom((z) => { const v = Math.max(1, Math.min(6, z * (e.deltaY < 0 ? 1.15 : 0.87))); if (v === 1) setPan({ x: 0, y: 0 }); return v; })} onDoubleClick={() => { setZoom((z) => (z > 1 ? 1 : 2.4)); setPan({ x: 0, y: 0 }); }}>
        <div className="grid h-full w-full place-items-center p-[max(8px,1.5vw)]">
          {video ? <video src={video} controls playsInline className="max-h-full max-w-full" onPointerDown={(e) => e.stopPropagation()} /> : (
            <div className="relative" style={{ aspectRatio: String(ratio(p)), width: `min(100%, calc((100dvh - 24px) * ${ratio(p)}))`, transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`, transition: st.current ? undefined : 'transform .2s' }}
              onClick={(e) => { if (!pick) return; const r = e.currentTarget.getBoundingClientRect(); void patch('photos', p.id, { focalX: (e.clientX - r.left) / r.width, focalY: (e.clientY - r.top) / r.height, focalSet: true }); setPick(false); toast('Đã nhớ vùng chủ thể. Khi dàn trang, vùng này luôn được giữ lại.'); }}>
              {(url ?? small) && <img src={url ?? small!} alt={p.caption ?? ''} draggable={false} className="h-full w-full object-contain" />}
              {(pick || (info && p.focalSet)) && <span className="pointer-events-none absolute h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${p.focalX * 100}%`, top: `${p.focalY * 100}%` }} />}
            </div>
          )}
        </div>
        {pick && <p className="absolute inset-x-0 top-20 text-center"><span className="rounded-full bg-black/70 px-4 py-2">Chạm vào khuôn mặt hoặc chủ thể chính trong ảnh</span></p>}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 pt-[max(10px,env(safe-area-inset-top))]" onPointerDown={(e) => e.stopPropagation()}>
          <span className="pl-2 text-sm tabular-nums opacity-80">{i + 1}/{n}</span>
          <div className="flex">
            {edit && <IconBtn n="heart" fill={p.favorite} label={p.favorite ? 'Bỏ yêu thích' : 'Yêu thích'} aria-pressed={p.favorite} className={p.favorite ? 'text-[#EBA79C]' : ''} onClick={() => void patch('photos', p.id, { favorite: !p.favorite })} />}
            <IconBtn n="play" label="Trình chiếu từ ảnh này" onClick={() => { play(itemsOfPhotos([...list.slice(i), ...list.slice(0, i)])); close(); }} />
            <IconBtn n="edit" label="Thông tin ảnh" aria-expanded={info} onClick={() => setInfo(!info)} />
            <IconBtn n="close" label="Đóng" onClick={close} />
          </div>
        </div>
        <button aria-label="Ảnh trước" className="absolute left-1 top-1/2 hidden h-24 w-14 -translate-y-1/2 place-items-center opacity-60 hover:opacity-100 sm:grid" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(-1)}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M15 5l-7 7 7 7" /></svg></button>
        <button aria-label="Ảnh sau" className="absolute right-1 top-1/2 hidden h-24 w-14 -translate-y-1/2 place-items-center opacity-60 hover:opacity-100 sm:grid" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(1)}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 5l7 7-7 7" /></svg></button>
        {!info && (p.caption || p.takenAt || age) && <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-6 pb-[max(18px,env(safe-area-inset-bottom))] pt-14">{p.caption && <p className="font-display text-xl">{p.caption}</p>}<p className="text-sm opacity-85">{[p.takenAt && (p.takenGuessed ? `Khoảng ${fmtDate(p.takenAt, 'month').toLowerCase()} (đoán)` : fmtDate(p.takenAt, 'full')), p.place, age].filter(Boolean).join('  ·  ')}</p></div>}
      </div>
      {info && <Info p={p} edit={edit} pickFocal={() => setPick(true)} hide={() => setInfo(false)} next={() => (n > 1 ? useBox.setState({ list: list.filter((x) => x.id !== p.id), i: Math.min(i, n - 2) }) : close())} />}
    </div>
  );
}
function Info({ p, edit, pickFocal, hide, next }: { p: Photo; edit: boolean; pickFocal: () => void; hide: () => void; next: () => void }) {
  const meta = useLib((s) => s.m.photoMeta.get(p.id)), people = useLib((s) => s.people), albums = useLib((s) => s.inAlbums.get(p.id)), am = useLib((s) => s.m.albums);
  const [tag, setTag] = useState('');
  const setDate = (v: string) => v && void patch('photos', p.id, { takenAt: v.length === 16 ? v + ':00' : v, takenSource: 'manual', takenGuessed: false });
  return (
    <aside className="absolute inset-x-0 bottom-0 z-10 max-h-[72dvh] overflow-auto rounded-t-2xl bg-paper p-5 text-ink sm:static sm:max-h-none sm:w-[360px] sm:rounded-none" aria-label="Thông tin ảnh">
      <div className="flex items-center justify-between"><h2 className="text-2xl">Thông tin ảnh</h2><IconBtn n="close" label="Ẩn thông tin" onClick={hide} /></div>
      <div className="grid gap-4 pt-3" key={p.id}>
        {edit ? <Field label="Chú thích"><textarea className="input" rows={2} defaultValue={p.caption} onBlur={(e) => void patch('photos', p.id, { caption: e.target.value.trim() })} /></Field> : p.caption && <p>{p.caption}</p>}
        <div className="grid gap-1.5"><Field label="Ngày giờ chụp">{edit ? <input className="input" type="datetime-local" defaultValue={p.takenAt.slice(0, 16)} onBlur={(e) => e.target.value !== p.takenAt.slice(0, 16) && setDate(e.target.value)} /> : <span>{fmtDate(p.takenAt, 'full')}</span>}</Field>
          <p className="text-sm" style={{ color: p.takenGuessed ? '#EBA79C' : 'var(--soft)' }}>{SOURCE_LABEL[p.takenSource]}{p.takenGuessed && edit && p.takenAt && <button className="ml-2 underline" onClick={() => void patch('photos', p.id, { takenGuessed: false, takenSource: 'manual' })}>Đúng ngày này rồi</button>}</p></div>
        {edit && <Field label="Địa điểm"><input className="input" defaultValue={p.place} onBlur={(e) => void patch('photos', p.id, { place: e.target.value.trim() })} /></Field>}
        <div className="field"><span>Có trong ảnh</span><div className="flex flex-wrap gap-2">{people.map((x) => { const on = p.peopleIds.includes(x.id); return <button key={x.id} disabled={!edit} aria-pressed={on} className={`btn btn-sm ${on ? 'btn-fill' : 'btn-line'}`} onClick={() => void patch('photos', p.id, { peopleIds: on ? p.peopleIds.filter((q) => q !== x.id) : [...p.peopleIds, x.id] })}>{x.name}</button>; })}{!people.length && <Link to="/ca-nhan/gia-dinh" onClick={close} className="text-sm underline">Thêm thành viên để gắn thẻ</Link>}</div></div>
        <div className="field"><span>Thẻ</span><div className="flex flex-wrap items-center gap-2">{p.tags.map((t) => <button key={t} disabled={!edit} className="btn btn-sm btn-line" onClick={() => void patch('photos', p.id, { tags: p.tags.filter((x) => x !== t) })}>{t}{edit && ' ×'}</button>)}{edit && <input aria-label="Thêm thẻ" placeholder="Thêm thẻ, nhấn Enter" className="input !min-h-10 !w-44" value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && tag.trim()) { void patch('photos', p.id, { tags: [...new Set([...p.tags, tag.trim().toLowerCase()])] }); setTag(''); } }} />}</div></div>
        {!!albums?.length && <div className="field"><span>Trong album</span><div className="grid gap-1">{albums.map((a) => am.get(a)).filter((a) => a && !a.deletedAt).map((a) => <Link key={a!.id} to={`/album/${a!.id}`} onClick={close} className="underline underline-offset-4">{a!.title}</Link>)}</div></div>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-soft"><dt>Kích thước</dt><dd>{p.w} × {p.h}</dd><dt>File gốc</dt><dd>{fmtBytes(p.bytes)}</dd>{meta?.fileName && <><dt>Tên file</dt><dd className="break-all">{meta.fileName}</dd></>}{meta?.camera && <><dt>Máy</dt><dd>{meta.camera}</dd></>}</dl>
        <div className="flex flex-wrap gap-2">
          {edit && p.kind === 'image' && <Btn sm onClick={pickFocal}>Chọn vùng chủ thể</Btn>}
          <Btn sm icon="down" onClick={async () => { const b = await mediaBlob(p.id, edit ? 'original' : 'uhd', p.variants); if (b) void download(b, meta?.fileName || `VTP-${p.takenAt.slice(0, 10) || p.id.slice(0, 6)}.jpg`); else toast('Ảnh gốc chưa có trên máy này. Hãy nối mạng rồi thử lại.', { bad: true }); }}>{edit ? 'Tải ảnh gốc' : 'Tải ảnh'}</Btn>
          {edit && <Btn sm kind="danger" icon="trash" onClick={async () => { if (!(await ask('Bỏ ảnh vào thùng rác?', 'Ảnh sẽ rời khỏi mọi album và có thể khôi phục trong 30 ngày. File gốc trên máy tính của bạn không bị ảnh hưởng.', 'Bỏ vào thùng rác', true))) return; next(); await trash('photos', p.id); toast('Đã bỏ ảnh vào thùng rác', { act: { label: 'Hoàn tác', run: () => void restore('photos', p.id) } }); }}>Xóa</Btn>}
        </div>
      </div>
    </aside>
  );
}
