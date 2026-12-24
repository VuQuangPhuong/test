import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { BookPage, Photo, Variant } from '@/core/types';
import { fmtRange } from '@/core/dates';
import { buildBook } from '@/core/book';
import type { CineItem } from '@/core/playlist';
import { cloudCfg, fn } from '@/data/cloud';
import { guestFn, onVercel } from '@/data/vshare';
import { Cinema } from '@/cinema/Cinema';
import { BookReader } from '@/ui/BookReader';
import { Gallery } from '@/ui/Gallery';
import { Story } from '@/ui/Story';
import { FitPage } from '@/ui/PageView';
import { Img, MediaCtx, type Resolver } from '@/ui/media';
import { Btn, Empty, Field, IconBtn, Seg, Sheet, toast } from '@/ui/kit';
import { Logo, Mark } from '@/ui/Logo';

interface GAlbum { id: string; title: string; place?: string; start_date?: string; end_date?: string; participants?: string; description?: string; intro?: string; journal?: string; outro?: string; template_id: string; cover_photo_id?: string; sort_mode: string }
interface Open { need?: 'pin'; label: string; session: string | null; albums: GAlbum[]; books: { album_id: string; template_id: string; pages: BookPage[] }[]; can: { download: boolean; comment: boolean; react: boolean; upload: boolean } }
export type GPhoto = Photo & { order: number };
const toPhoto = (r: Record<string, unknown>): GPhoto => ({ id: r.id, w: r.w, h: r.h, kind: r.kind, takenAt: r.taken_at ?? '', takenGuessed: r.taken_guessed, takenSource: r.taken_guessed ? 'folder' : 'exif', favorite: r.favorite, focalX: r.focal_x, focalY: r.focal_y, place: r.place ?? undefined, caption: r.caption ?? undefined, durationSec: r.duration_sec, variants: r.variants, phash: r.phash ?? '', sha256: '', peopleIds: [], tags: [], mime: '', bytes: 0, createdAt: 0, updatedAt: 0, order: r.order }) as unknown as GPhoto;

/** Kho xem cho khách: chỉ nói chuyện với cổng chia sẻ, không đọc gì từ kho gia đình trên máy. */
export function useGuest(token: string | undefined) {
  const [o, setO] = useState<Open | null>(null), [err, setErr] = useState<{ code?: string; message: string } | null>(null), sess = useRef<string | null>(null), cache = useRef(new Map<string, { u: string; t: number }>()), wait = useRef<{ photoId: string; variant: Variant; ok: (u: string | null) => void }[]>([]), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const call = useCallback(<T,>(body: object) => (onVercel ? guestFn<T>({ token, session: sess.current, ...body }) : fn<T>('share', { token, session: sess.current, ...body })), [token]);
  const open = useCallback(async (pin?: string) => { try { const key = `vtp.s.${token?.slice(0, 12)}`; sess.current ??= sessionStorage.getItem(key); const r = await call<Open>({ action: 'open', pin }); if (r.session) { sess.current = r.session; sessionStorage.setItem(key, r.session); } setErr(null); setO(r); } catch (e) { setErr(e as { code?: string; message: string }); } }, [call, token]);
  useEffect(() => { if (!onVercel && !cloudCfg()) setErr({ message: 'Trang này chưa được nối với máy chủ của gia đình.' }); else if (token) void open(); }, [open, token]);
  const media = useCallback<Resolver>((photoId, variant) => new Promise((ok) => {
    const k = `${photoId}/${variant}`, h = cache.current.get(k); if (h && h.t > Date.now()) return ok(h.u);
    wait.current.push({ photoId, variant, ok }); clearTimeout(timer.current);
    timer.current = setTimeout(async () => { const b = wait.current.splice(0); for (let i = 0; i < b.length; i += 40) { const part = b.slice(i, i + 40); try { const alt: Record<string, Variant[]> = { thumb: ['thumb'], preview: ['preview', 'thumb'], fhd: ['fhd', 'preview', 'thumb'], uhd: ['uhd', 'fhd', 'preview'], original: ['original'] }; const items = part.flatMap((x) => alt[x.variant]!.map((variant) => ({ photoId: x.photoId, variant }))); const r = await call<{ urls: Record<string, string>; ttl?: number }>({ action: 'urls', items }); part.forEach((x) => { const u = alt[x.variant]!.map((v) => r.urls[`${x.photoId}/${v}`]).find(Boolean); const full = u ? (onVercel ? '' : cloudCfg()!.url) + u : null; if (full) cache.current.set(`${x.photoId}/${x.variant}`, { u: full, t: Date.now() + (r.ttl ?? 1800) * 850 }); x.ok(full); }); } catch { part.forEach((x) => x.ok(null)); } } }, 30);
  }), [call]);
  const photos = useCallback(async (a: GAlbum) => { const r = await call<{ photos: Record<string, unknown>[] }>({ action: 'photos', albumId: a.id }); const l = r.photos.map(toPhoto); return a.sort_mode === 'manual' ? l.sort((x, y) => x.order - y.order) : l.sort((x, y) => ((x.takenAt || '9') < (y.takenAt || '9') ? -1 : 1)); }, [call]);
  return { o, err, open, call, media, photos };
}
export const guestBook = (a: GAlbum, ps: Photo[], b?: { template_id: string; pages: BookPage[] }) => { const have = new Set(ps.map((p) => p.id)); return b?.pages?.length ? b.pages.map((p) => ({ ...p, els: p.els.map((e) => (e.type === 'photo' && e.photoId && !have.has(e.photoId) ? { ...e, photoId: null } : e)) })) : buildBook({ title: a.title, place: a.place, names: a.participants, startDate: a.start_date, endDate: a.end_date, intro: a.intro || a.description, journal: a.journal, outro: a.outro, coverPhotoId: a.cover_photo_id, templateId: a.template_id, photos: ps }); };

export default function Shared() {
  const { token } = useParams(), g = useGuest(token), { o, err } = g, [pin, setPin] = useState(''), [all, setAll] = useState<Record<string, GPhoto[]>>({}), [cur, setCur] = useState<string | null>(null), [v, setV] = useState<'sach' | 'chuyen' | 'anh'>('sach'), [cine, setCine] = useState<CineItem[] | null>(null), [box, setBox] = useState<{ l: Photo[]; i: number } | null>(null);
  const { photos: loadPhotos } = g;
  useEffect(() => { if (!o || o.need) return; for (const a of o.albums) void loadPhotos(a).then((p) => setAll((x) => ({ ...x, [a.id]: p }))).catch(() => {}); if (o.albums.length === 1) setCur(o.albums[0]!.id); }, [o, loadPhotos]);
  const a = o?.albums?.find((x) => x.id === cur), ps = a ? all[a.id] : undefined;
  const pages = useMemo(() => (a && ps ? guestBook(a, ps, o!.books.find((b) => b.album_id === a.id)) : null), [a, ps, o]);
  const show = (ids: GAlbum[]) => setCine(ids.flatMap((x) => (all[x.id] ?? []).map((photo, i) => ({ photo, album: x.title, note: i === 0 ? x.intro?.split('\n')[0] : undefined }))));
  if (err && err.code !== 'wrong' && err.code !== 'locked') return <main className="grid min-h-[100dvh] place-content-center px-6"><Empty title={err.code === 'expired' ? 'Đường link đã hết hạn' : 'Không mở được album'}>{err.message} Bạn nhắn người gửi xin đường link mới nhé.</Empty></main>;
  if (!o) return <main className="grid min-h-[100dvh] place-content-center justify-items-center gap-4 text-soft"><Mark size={64} />Đang mở album…</main>;
  if (o.need === 'pin') return <main className="grid min-h-[100dvh] place-content-center px-6"><form className="grid max-w-sm justify-items-center gap-5 text-center" onSubmit={(e) => { e.preventDefault(); void g.open(pin); }}><Mark size={72} /><h1 className="text-4xl">Album của gia đình</h1><p className="text-soft">Nhập mã PIN người thân đã gửi cho bạn.</p><input autoFocus aria-label="Mã PIN" className="input text-center text-3xl tracking-[.35em]" type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />{err && <p role="alert" className="text-accent">{err.message}</p>}<button className="btn btn-fill" disabled={pin.length < 4}>Mở album</button></form></main>;
  if (!o.albums.length) return <main className="grid min-h-[100dvh] place-content-center px-6"><Empty title="Album chưa được mở">Chủ album đang để riêng tư. Bạn nhắn lại người gửi nhé.</Empty></main>;
  return (
    <MediaCtx.Provider value={g.media}>
      <header className="wrap flex h-16 items-center justify-between"><Logo compact />{o.albums.length > 1 && a && <Btn sm onClick={() => setCur(null)}>Tất cả album</Btn>}</header>
      {!a ? <main className="wrap py-8"><h1 className="text-[clamp(2.6rem,7vw,5rem)] italic">Chuyện nhà mình</h1><div className="py-6"><Btn kind="fill" icon="play" onClick={() => show(o.albums)}>Trình chiếu tất cả</Btn></div><ul className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-4">{o.albums.map((x) => <li key={x.id}><button className="block w-full text-left" onClick={() => setCur(x.id)}><div className="spine shadow-book overflow-hidden rounded-r-[4px]">{all[x.id] ? <FitPage page={guestBook(x, all[x.id]!, o.books.find((b) => b.album_id === x.id))[0]!} /> : <div className="aspect-[4/5] bg-alt" />}</div><span className="block pt-3 font-medium">{x.title}</span></button></li>)}</ul></main>
        : <main className="wrap pb-20 pt-4"><h1 className="text-[clamp(2.2rem,6vw,4.2rem)]">{a.title}</h1><p className="pt-2 text-soft">{[a.place, fmtRange(a.start_date || ps?.[0]?.takenAt, a.end_date || ps?.filter((p) => p.takenAt).at(-1)?.takenAt), ps && `${ps.length} ảnh`].filter(Boolean).join('  ·  ')}</p>
          <div className="flex flex-wrap items-center gap-3 py-6"><Btn kind="fill" icon="play" disabled={!ps?.length} onClick={() => show([a])}>Trình chiếu</Btn><Seg label="Cách xem" value={v} set={setV} options={[['sach', 'Lật sách'], ['chuyen', 'Kể chuyện'], ['anh', 'Thư viện']]} />{o.can.upload && <GuestUpload call={g.call} albumId={a.id} />}</div>
          {!ps || !pages ? <p className="py-20 text-center text-soft">Đang lấy ảnh…</p> : v === 'sach' ? <BookReader key={a.id} pages={pages} /> : v === 'chuyen' ? <Story d={{ title: a.title, intro: a.intro, journal: a.journal, outro: a.outro }} photos={ps} open={(p) => setBox({ l: ps, i: ps.findIndex((x) => x.id === p.id) })} /> : <Gallery photos={ps} open={(p) => setBox({ l: ps, i: ps.findIndex((x) => x.id === p.id) })} />}
          {(o.can.comment || o.can.react) && <Social call={g.call} albumId={a.id} comment={o.can.comment} />}</main>}
      {box && <GuestBox {...box} set={(i) => setBox({ l: box.l, i })} close={() => setBox(null)} can={o.can} call={g.call} media={g.media} />}
      {cine && <Cinema guest items={cine} exit={() => setCine(null)} title="Chuyện nhà mình" />}
    </MediaCtx.Provider>
  );
}
type Call = <T>(b: object) => Promise<T>;
const visitor = () => { let v = localStorage.getItem('vtp.visitor'); if (!v) localStorage.setItem('vtp.visitor', (v = crypto.randomUUID())); return v; };
const loved = (): string[] => { try { return JSON.parse(localStorage.getItem('vtp.loved') ?? '[]'); } catch { return []; } };
function GuestBox({ l, i, set, close, can, call, media }: { l: Photo[]; i: number; set: (i: number) => void; close: () => void; can: Open['can']; call: Call; media: Resolver }) {
  const p = l[i]!, n = l.length, [hearts, setH] = useState(loved), on = hearts.includes(p.id), st = useRef<{ x: number; y: number } | null>(null);
  const go = (d: number) => set((i + d + n) % n);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') set((i + 1) % n); if (e.key === 'ArrowLeft') set((i - 1 + n) % n); if (e.key === 'Escape') close(); }; addEventListener('keydown', k); document.body.style.overflow = 'hidden'; return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; }; }, [i, n, set, close]);
  return <div role="dialog" aria-modal aria-label="Xem ảnh" className="fixed inset-0 z-[70] bg-[#14100D] text-[#F5EDE3]" style={{ touchAction: 'none' }} onPointerDown={(e) => { st.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={(e) => { const s = st.current; if (!s || (e.target as HTMLElement).closest('button')) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1); else if (dy > 90) close(); }}><Img id={p.id} v="fhd" alt={p.caption} eager className="h-full w-full object-contain" /><div className="absolute inset-x-0 top-0 flex justify-end p-2">{can.react && <IconBtn n="heart" fill={on} label="Thả tim" aria-pressed={on} className={on ? 'text-[#EBA79C]' : ''} onClick={() => { const x = on ? hearts.filter((q) => q !== p.id) : [...hearts, p.id]; setH(x); localStorage.setItem('vtp.loved', JSON.stringify(x)); void call({ action: 'react', photoId: p.id, visitor: visitor(), on: !on }).catch(() => {}); }} />}{can.download && <IconBtn n="down" label="Tải ảnh" onClick={async () => { const u = await media(p.id, 'uhd'); if (!u) return toast('Chưa tải được ảnh', { bad: true }); const { download } = await import('@/ui/kit'); void download(await (await fetch(u)).blob(), `anh-${p.takenAt.slice(0, 10) || i + 1}.webp`); }} />}<IconBtn n="close" label="Đóng" onClick={close} /></div><IconBtn n="prev" label="Ảnh trước" className="!absolute left-1 top-1/2" onClick={() => go(-1)} /><IconBtn n="next" label="Ảnh sau" className="!absolute right-1 top-1/2" onClick={() => go(1)} />{p.caption && <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-6 pt-12 font-display text-xl">{p.caption}</p>}</div>;
}
function Social({ call, albumId, comment }: { call: Call; albumId: string; comment: boolean }) {
  const [s, setS] = useState<{ hearts: Record<string, number>; comments: { id: string; author: string; body: string; created_at: string }[] } | null>(null), [f, setF] = useState({ author: localStorage.getItem('vtp.author') ?? '', body: '' });
  const load = useCallback(() => void call<NonNullable<typeof s>>({ action: 'social', albumId }).then(setS).catch(() => {}), [call, albumId]);
  useEffect(load, [load]);
  const n = Object.values(s?.hearts ?? {}).reduce((a, b) => a + b, 0);
  return <section className="mx-auto max-w-2xl pt-16"><p className="text-soft">{n > 0 && `${n} lượt thả tim`}</p>{comment && <><h2 className="py-4 text-3xl">Gửi lời nhắn</h2><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); try { await call({ action: 'comment', albumId, ...f }); localStorage.setItem('vtp.author', f.author); setF({ ...f, body: '' }); toast('Đã gửi lời nhắn'); load(); } catch (x) { toast((x as Error).message, { bad: true }); } }}><Field label="Tên của bạn"><input required maxLength={60} className="input" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} /></Field><Field label="Lời nhắn"><textarea required maxLength={1000} rows={3} className="input" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field><div><button className="btn btn-fill">Gửi lời nhắn</button></div></form><ul className="grid gap-4 pt-8">{s?.comments.map((c) => <li key={c.id} className="border-b border-line pb-3"><b className="font-semibold">{c.author}</b> <span className="text-sm text-soft">{new Date(c.created_at).toLocaleDateString('vi-VN')}</span><p>{c.body}</p></li>)}</ul></>}</section>;
}
function GuestUpload({ call, albumId }: { call: Call; albumId: string }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(localStorage.getItem('vtp.author') ?? ''), [p, setP] = useState<string>('');
  const send = async (l: FileList | null) => { if (!l?.length) return; let ok = 0; localStorage.setItem('vtp.author', name); for (const [i, f] of [...l].entries()) { setP(`Đang gửi ${i + 1}/${l.length}…`); try { const r = await call<{ url: string }>({ action: 'upload', albumId, name: f.name, author: name }); const x = await fetch(cloudCfg()!.url + r.url, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f }); if (x.ok) ok++; } catch (e) { toast((e as Error).message, { bad: true }); } } setP(''); if (ok) { toast(`Đã gửi ${ok} ảnh. Ảnh sẽ hiện sau khi chủ album duyệt.`); setOpen(false); } };
  return <><Btn icon="plus" onClick={() => setOpen(true)}>Góp ảnh</Btn><Sheet open={open} close={() => setOpen(false)} title="Góp ảnh vào album"><div className="grid gap-4"><Field label="Tên của bạn"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>{p ? <p role="status">{p}</p> : <input aria-label="Chọn ảnh" type="file" multiple accept="image/*,video/mp4,video/quicktime" onChange={(e) => void send(e.target.files)} />}</div></Sheet></>;
}
