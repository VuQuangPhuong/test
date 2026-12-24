import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Album, BookPage, El, FrameKind, Photo, PhotoEl, ShapeEl, TextEl, Texture } from '@/core/types';
import { PAGE_H, PAGE_W, ratio, uid } from '@/core/types';
import { buildBook, coverPage, refreshBook } from '@/core/book';
import { fmtDate } from '@/core/dates';
import { moveItem } from '@/core/order';
import { FONTS } from '@/themes/fonts';
import { STICKERS } from '@/themes/stickers';
import { STYLE_LIST } from '@/themes/styles';
import { lookOf, TEMPLATES, tplName } from '@/themes/templates';
import { eid, P, S, T, TAPE } from '@/themes/kit';
import { makeCtx } from '@/core/book';
import { useAlbumPhotos, useLib, childOf } from '@/data/lib';
import { bookInput, pagesOf, saveBook } from '@/data/books';
import { create, patch, trash } from '@/data/repo';
import { ask, Btn, Empty, Field, IconBtn, Seg, Sheet, toast } from '@/ui/kit';
import { ElView, elStyle, FitPage, PageView, textureCss } from '@/ui/PageView';
import { BookReader } from '@/ui/BookReader';
import { Icon } from '@/ui/icons';
import { Img } from '@/ui/media';
import { suggestTemplates } from '@/themes/suggest';
import { type Handle, resize, rotateTo, snap } from './geometry';

const COLORS = ['#FAF7F2', '#F5EDE3', '#E8D8C4', '#A8B5A2', '#D9A7A0', '#5A4438', '#292724', '#C6A96B', '#FFFFFF', '#A84B3F', '#33435A', '#3F5A4A', '#F2D9A0', '#E3B7AE'];
const FRAMES: [FrameKind, string][] = [['none', 'Không viền'], ['mat', 'Viền giấy'], ['polaroid', 'Polaroid'], ['rounded', 'Bo góc'], ['arch', 'Vòm'], ['circle', 'Tròn'], ['torn', 'Giấy xé'], ['stamp', 'Con tem'], ['film', 'Phim'], ['shadow', 'Đổ bóng'], ['thin', 'Nét mảnh']];
const TEX: [Texture, string][] = [['none', 'Trơn'], ['paper', 'Giấy'], ['kraft', 'Kraft'], ['linen', 'Vải'], ['grid', 'Ô lưới'], ['dots', 'Chấm'], ['lines', 'Dòng kẻ']];
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
type Tab = 'anh' | 'chu' | 'hinh' | 'trang' | 'lop';

export default function Studio() {
  const { id } = useParams(), album = useLib((s) => (id ? s.m.albums.get(id) : undefined)), photos = useAlbumPhotos(id), child = childOf(album);
  const [pages, setPages] = useState<BookPage[] | null>(null), [cur, setCur] = useState(0), [sel, setSel] = useState<string | null>(null), [tab, setTab] = useState<Tab>('anh'), [crop, setCrop] = useState(false), [edit, setEdit] = useState(false), [state, setState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const [guides, setGuides] = useState<{ gx: number[]; gy: number[] }>({ gx: [], gy: [] }), [auto, setAuto] = useState(false), [view, setView] = useState<'' | 'phone' | 'laptop' | 'tv'>(''), [strip, setStrip] = useState(false);
  const past = useRef<BookPage[][]>([]), future = useRef<BookPage[][]>([]), live = useRef<BookPage[] | null>(null), [, bump] = useState(0);
  const stage = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0.5);
  useEffect(() => { if (album && !live.current && photos.length) { live.current = pagesOf(album); setPages(live.current); } }, [album, photos.length]);
  useEffect(() => { const el = stage.current; if (!el) return; const f = () => setScale(Math.max(0.2, Math.min((el.clientWidth - 40) / PAGE_W, (el.clientHeight - 40) / PAGE_H, 1.1))); const o = new ResizeObserver(f); o.observe(el); f(); return () => o.disconnect(); }, [pages === null]); // eslint-disable-line

  /* Lịch sử + tự lưu */
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), albumRef = useRef(album); albumRef.current = album;
  const saveNow = useCallback(async () => { clearTimeout(timer.current); if (!live.current || !albumRef.current) return; setState('saving'); await saveBook(albumRef.current, live.current); setState('saved'); }, []);
  const apply = useCallback((next: BookPage[]) => { live.current = next; setPages(next); setState('dirty'); clearTimeout(timer.current); timer.current = setTimeout(() => void saveNow(), 900); }, [saveNow]);
  const mark = useCallback(() => { if (live.current) { past.current = [...past.current.slice(-79), live.current]; future.current = []; } }, []);
  const commit = useCallback((next: BookPage[]) => { mark(); apply(next); }, [apply, mark]);
  const undo = useCallback(() => { const p = past.current.pop(); if (p && live.current) { future.current.push(live.current); apply(p); setSel(null); bump((x) => x + 1); } }, [apply]);
  const redo = useCallback(() => { const p = future.current.pop(); if (p && live.current) { past.current.push(live.current); apply(p); setSel(null); bump((x) => x + 1); } }, [apply]);
  useEffect(() => { const f = () => { if (document.hidden) void saveNow(); }; document.addEventListener('visibilitychange', f); return () => { document.removeEventListener('visibilitychange', f); if (timer.current) void saveNow(); }; }, [saveNow]);

  const pg = pages?.[Math.min(cur, (pages?.length ?? 1) - 1)], el = pg?.els.find((e) => e.id === sel);
  const setPage = useCallback((f: (p: BookPage) => BookPage, hist = true) => { const c = live.current; if (!c) return; const n = c.map((p, i) => (i === cur ? { ...f(p), edited: true } : p)); if (hist) commit(n); else apply(n); }, [cur, commit, apply]);
  const setEl = useCallback((eid_: string, p: Partial<El>, hist = true) => setPage((x) => ({ ...x, els: x.els.map((e) => (e.id === eid_ ? ({ ...e, ...p } as El) : e)) }), hist), [setPage]);
  const add = useCallback((e: El) => { if (pg?.locked) return toast('Trang này đang khóa. Mở khóa để chỉnh.'); setPage((x) => ({ ...x, els: [...x.els, e] })); setSel(e.id); setCrop(false); }, [setPage, pg?.locked]);
  const del = useCallback(() => { if (!el || el.locked || pg?.locked) return; setPage((x) => ({ ...x, els: x.els.filter((e) => e.id !== el.id) })); setSel(null); }, [el, pg?.locked, setPage]);
  const dup = useCallback(() => { if (el) add({ ...el, id: eid(), x: el.x + 24, y: el.y + 24, locked: false } as El); }, [el, add]);

  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).closest('input,textarea,select,dialog')) return;
      const m = ev.ctrlKey || ev.metaKey, key = ev.key.toLowerCase();
      if (m && key === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); } else if (m && key === 'y') { ev.preventDefault(); redo(); } else if (m && key === 'd') { ev.preventDefault(); dup(); } else if (key === 'delete' || key === 'backspace') del(); else if (key === 'escape') { setSel(null); setCrop(false); }
      else if (key.startsWith('arrow') && el && !el.locked && !pg?.locked) { ev.preventDefault(); const d = ev.shiftKey ? 20 : 2; setEl(el.id, { x: el.x + (key === 'arrowright' ? d : key === 'arrowleft' ? -d : 0), y: el.y + (key === 'arrowdown' ? d : key === 'arrowup' ? -d : 0) }); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [undo, redo, dup, del, el, pg?.locked, setEl]);

  /* Kéo, giãn, xoay, dời ảnh trong khung */
  const drag = (ev: React.PointerEvent, e: El, kind: 'move' | 'rotate' | Handle) => {
    if (ev.button) return;
    ev.stopPropagation(); setSel(e.id); if (e.id !== sel) { setCrop(false); setEdit(false); }
    if (e.locked || pg?.locked || edit) return;
    const s = { x: ev.clientX, y: ev.clientY }, r = stage.current!.querySelector('[data-page]')!.getBoundingClientRect(); let moved = false;
    const mv = (m: PointerEvent) => {
      const dx = (m.clientX - s.x) / scale, dy = (m.clientY - s.y) / scale;
      if (!moved) { if (Math.hypot(dx, dy) < 3) return; moved = true; mark(); }
      if (kind === 'rotate') return setEl(e.id, { rot: rotateTo(e, (m.clientX - r.left) / scale, (m.clientY - r.top) / scale) }, false);
      if (kind === 'move') {
        if (crop && e.type === 'photo') { const f = 1 / Math.max(0.15, e.zoom); return setEl(e.id, { cx: clamp(e.cx - (dx / e.w) * f * 1.6), cy: clamp(e.cy - (dy / e.h) * f * 1.6) }, false); }
        const b = snap({ x: e.x + dx, y: e.y + dy, w: e.w, h: e.h }, pg!.els.filter((o) => o.id !== e.id), 6 / scale); setGuides(b); return setEl(e.id, { x: b.x, y: b.y }, false);
      }
      setEl(e.id, resize(e, kind, dx, dy, e.type === 'sticker' || (e.type === 'photo' && kind.length === 2)), false);
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setGuides({ gx: [], gy: [] }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  /* Thả ảnh: vào khung trống/khung có sẵn thì thay ảnh, ngoài ra tạo khung mới */
  const drop = (ev: React.DragEvent) => {
    ev.preventDefault(); const pid = ev.dataTransfer.getData('text/vtp-photo'), p = photos.find((x) => x.id === pid); if (!p || pg?.locked) return;
    const r = stage.current!.querySelector('[data-page]')!.getBoundingClientRect(), x = (ev.clientX - r.left) / scale, y = (ev.clientY - r.top) / scale;
    const hit = [...pg!.els].reverse().find((e) => e.type === 'photo' && !e.locked && x > e.x && x < e.x + e.w && y > e.y && y < e.y + e.h);
    if (hit) { setEl(hit.id, { photoId: p.id, cx: p.focalX, cy: p.focalY, zoom: 1 }); setSel(hit.id); } else place(p, x, y);
  };
  const place = (p: Photo, x = PAGE_W / 2, y = PAGE_H / 2) => { const w = ratio(p) >= 1 ? 460 : 320, h = w / ratio(p); add(P(p, x - w / 2, y - h / 2, w, h, 'none', { force: true })); };
  const tapPhoto = (p: Photo) => { if (el?.type === 'photo' && !el.locked) setEl(el.id, { photoId: p.id, cx: p.focalX, cy: p.focalY, zoom: 1 }); else { const e = pg?.els.find((q): q is PhotoEl => q.type === 'photo' && !q.photoId); if (e) setEl(e.id, { photoId: p.id, cx: p.focalX, cy: p.focalY }); else place(p); } };

  /* Trang */
  const blank = (): BookPage => { const L = lookOf(album!.templateId); return { id: uid(), kind: 'photos', bg: L.pal.bg, texture: L.st.texture, els: [], edited: true, t0: pg?.t1, t1: pg?.t1 }; };
  const insert = (p: BookPage, at = cur + 1) => { const c = live.current!, i = Math.max(1, Math.min(c.length - 1, at)); commit([...c.slice(0, i), p, ...c.slice(i)]); setCur(i); setSel(null); };
  const cycle = useRef(0);
  const relayout = () => { if (!pg || pg.locked) return; const ps = pg.els.flatMap((e) => (e.type === 'photo' && e.photoId ? [photos.find((q) => q.id === e.photoId)] : [])).filter((p): p is Photo => !!p); if (!ps.length) return toast('Trang này chưa có ảnh để đổi bố cục'); cycle.current++; const L = lookOf(album!.templateId), all = [L.st, ...STYLE_LIST.filter((s) => s.id !== L.st.id)], st = all[cycle.current % all.length]!, c = { ...makeCtx(bookInput(album!)), pal: L.pal, fonts: L.fonts, motifs: L.motifs }; const n = ps.length === 1 && cycle.current % 2 ? st.full(c, ps[0]!, cycle.current) : st.photos(c, ps.slice(0, 4), cycle.current); setPage((x) => ({ ...x, els: n.els, bg: n.bg, texture: n.texture })); setSel(null); };
  const order = (d: 'up' | 'dn' | 'top' | 'bot') => { if (!el) return; setPage((x) => { const i = x.els.findIndex((e) => e.id === el.id); return { ...x, els: moveItem(x.els, i, d === 'up' ? Math.min(x.els.length - 1, i + 1) : d === 'dn' ? Math.max(0, i - 1) : d === 'top' ? x.els.length - 1 : 0) }; }); };
  const align = (a: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => { if (!el) return; setEl(el.id, a === 'l' ? { x: 60 } : a === 'c' ? { x: (PAGE_W - el.w) / 2 } : a === 'r' ? { x: PAGE_W - 60 - el.w } : a === 't' ? { y: 60 } : a === 'm' ? { y: (PAGE_H - el.h) / 2 } : { y: PAGE_H - 60 - el.h }); };

  if (!album) return <Empty title="Không tìm thấy album" />;
  if (!photos.length) return <Empty title="Album chưa có ảnh" action={<Link className="btn btn-fill" to={`/them?album=${album.id}`}>Thêm ảnh</Link>}>Thêm ảnh trước, rồi quay lại thiết kế.</Empty>;
  if (!pages || !pg) return null;
  return (
    <div className="fixed inset-0 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] bg-alt">
      <header className="flex items-center gap-1 border-b border-line bg-paper px-2 py-1.5"><Link to={`/album/${album.id}`} className="icon-btn" aria-label="Về album" onClick={() => void saveNow()}><Icon n="prev" /></Link><div className="min-w-0 flex-1"><h1 className="truncate font-sans text-[1rem] font-medium" style={{ fontFamily: 'var(--body)' }}>{album.title}</h1><p className="text-xs text-soft" role="status">{{ saved: 'Đã lưu', dirty: 'Đang có thay đổi…', saving: 'Đang lưu…' }[state]}</p></div>
        <IconBtn n="undo" label="Hoàn tác (Ctrl Z)" disabled={!past.current.length} onClick={undo} /><IconBtn n="redo" label="Làm lại (Ctrl Y)" disabled={!future.current.length} onClick={redo} /><Btn sm icon="wand" className="max-sm:!px-2" onClick={() => setAuto(true)}><span className="max-sm:hidden">Thiết kế tự động</span></Btn><Btn sm icon="play" className="max-sm:!px-2" onClick={() => setView('laptop')}><span className="max-sm:hidden">Xem trước</span></Btn></header>
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_38dvh] lg:grid-cols-[150px_minmax(0,1fr)_330px] lg:grid-rows-[minmax(0,1fr)]">
        <aside className={`${strip ? 'fixed inset-y-0 left-0 z-30 w-[170px] shadow-2xl' : 'hidden'} overflow-y-auto border-r border-line bg-paper p-3 lg:static lg:block lg:w-auto lg:shadow-none`} aria-label="Các trang">
          <ol className="grid gap-3">{pages.map((p, i) => <li key={p.id} draggable={i > 0 && i < pages.length - 1} onDragStart={(e) => e.dataTransfer.setData('text/vtp-page', String(i))} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const f = Number(e.dataTransfer.getData('text/vtp-page')); if (f > 0 && i > 0 && i < pages.length - 1 && f !== i) { commit(moveItem(pages, f, i).map((x, k) => (k === i ? { ...x, edited: true } : x))); setCur(i); } }}><button aria-current={i === cur} aria-label={`Trang ${i + 1}`} onClick={() => { setCur(i); setSel(null); setStrip(false); }} className="relative block" style={{ outline: i === cur ? '3px solid var(--accent)' : '1px solid var(--line)', outlineOffset: 1 }}><PageView page={p} width={118} /></button><span className="flex items-center gap-1 pt-1 text-xs text-soft">{i === 0 ? 'Bìa' : i + 1}{p.locked && <Icon n="lock" size={13} />}{p.edited && !p.locked && ' · đã chỉnh'}</span></li>)}</ol><Btn sm className="mt-3 w-full" icon="plus" onClick={() => insert(blank())}>Trang mới</Btn></aside>
        <div ref={stage} className="relative grid min-h-0 place-items-center overflow-hidden" onPointerDown={() => { setSel(null); setCrop(false); setEdit(false); }} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
          <div data-page className="relative shadow-book" style={{ width: PAGE_W * scale, height: PAGE_H * scale }}><div style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute', background: pg.bg }}>
            <div style={{ position: 'absolute', inset: 0, ...textureCss(pg.texture), mixBlendMode: 'multiply' }} />
            <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>{pg.els.map((e) => <div key={e.id} data-el={e.type} style={{ ...elStyle(e), cursor: e.locked || pg.locked ? 'default' : crop && e.id === sel ? 'grab' : 'move', touchAction: 'none', zIndex: crop && e.id === sel ? 2 : undefined }} onPointerDown={(ev) => drag(ev, e, 'move')} onDoubleClick={() => { if (e.locked || pg.locked) return; if (e.type === 'text') setEdit(true); if (e.type === 'photo') setCrop(true); }}>{edit && e.id === sel && e.type === 'text' ? <textarea autoFocus defaultValue={e.text} onPointerDown={(x) => x.stopPropagation()} onBlur={(x) => { if (x.target.value !== e.text) setEl(e.id, { text: x.target.value }); setEdit(false); }} style={{ width: '100%', height: '100%', minHeight: e.size * 2, resize: 'none', background: 'rgba(255,255,255,.75)', color: '#292724', font: `${e.weight ?? 400} ${e.size}px ${FONTS[e.font]?.css}`, lineHeight: e.lh, textAlign: e.align, border: 0, outline: '3px solid var(--accent)' }} /> : <ElView e={e} big empty />}</div>)}</div>
            {guides.gx.map((x) => <div key={'x' + x} style={{ position: 'absolute', left: x, top: 0, bottom: 0, width: 1.5 / scale, background: '#C4574B' }} />)}{guides.gy.map((y) => <div key={'y' + y} style={{ position: 'absolute', top: y, left: 0, right: 0, height: 1.5 / scale, background: '#C4574B' }} />)}
            {el && !edit && <div style={{ ...elStyle(el), opacity: 1, outline: `${2 / scale}px ${crop ? 'dashed' : 'solid'} #B65A44`, pointerEvents: 'none' }}>{!el.locked && !pg.locked && !crop && <>{HANDLES.filter((h) => h.length === 2 || el.type !== 'sticker').map((h) => <span key={h} onPointerDown={(ev) => drag(ev, el, h)} style={{ position: 'absolute', pointerEvents: 'auto', touchAction: 'none', width: 34 / scale, height: 34 / scale, display: 'grid', placeItems: 'center', left: h.includes('w') ? 0 : h.includes('e') ? '100%' : '50%', top: h.includes('n') ? 0 : h.includes('s') ? '100%' : '50%', transform: 'translate(-50%,-50%)', cursor: `${h}-resize` }}><i style={{ width: 13 / scale, height: 13 / scale, borderRadius: h.length === 2 ? '50%' : 3 / scale, background: '#fff', border: `${2 / scale}px solid #B65A44` }} /></span>)}<span aria-label="Xoay" onPointerDown={(ev) => drag(ev, el, 'rotate')} style={{ position: 'absolute', pointerEvents: 'auto', touchAction: 'none', left: '50%', top: -44 / scale, width: 36 / scale, height: 36 / scale, transform: 'translateX(-50%)', borderRadius: '50%', background: '#fff', border: `${2 / scale}px solid #B65A44`, cursor: 'grab', display: 'grid', placeItems: 'center' }}><Icon n="redo" size={18 / scale} /></span></>}</div>}
          </div></div>
          {pg.locked && <p className="absolute bottom-3 rounded-full bg-paper px-4 py-1.5 text-sm shadow">Trang đã khóa. Dàn trang tự động sẽ không đụng tới.</p>}
        </div>
        <aside className="min-h-0 overflow-y-auto border-l border-line bg-paper p-4 max-lg:border-t" aria-label="Công cụ">
          {el ? <Inspector key={el.id} e={el} set={(p, h) => setEl(el.id, p, h)} mark={mark} crop={crop} setCrop={setCrop} order={order} align={align} dup={dup} del={del} back={() => setSel(null)} pageLocked={!!pg.locked} edit={() => setEdit(true)} /> : <>
            <Seg<Tab> label="Công cụ" value={tab} set={setTab} options={[['anh', 'Ảnh'], ['chu', 'Chữ'], ['hinh', 'Hình'], ['trang', 'Trang'], ['lop', 'Lớp']]} />
            <div className="pt-4">{tab === 'anh' && <Tray photos={photos} used={pages} tap={tapPhoto} />}{tab === 'chu' && <Texts add={add} look={lookOf(album.templateId)} photo={photos.find((p) => pg.els.some((e) => e.type === 'photo' && e.photoId === p.id))} place={album.place} />}{tab === 'hinh' && <Shapes add={add} accent={lookOf(album.templateId).pal.accent} />}
              {tab === 'trang' && <PagePanel pg={pg} set={setPage} relayout={relayout} insert={insert} blank={blank} remove={() => { if (cur === 0 || cur === pages.length - 1) return toast('Không xóa được bìa'); commit(pages.filter((_, i) => i !== cur)); setCur(Math.max(0, cur - 1)); }} lock={() => commit(pages.map((p, i) => (i === cur ? { ...p, locked: !p.locked, edited: true } : p)))} />}
              {tab === 'lop' && <ul className="grid gap-1">{[...pg.els].reverse().map((e) => <li key={e.id}><button className="flex w-full items-center gap-3 rounded px-2 py-2 text-left hover:bg-alt" onClick={() => setSel(e.id)}><Icon n={e.type === 'photo' ? 'image' : e.type === 'text' ? 'text' : e.type === 'sticker' ? 'sticker' : 'grid'} size={18} /><span className="truncate">{e.type === 'photo' ? 'Ảnh' : e.type === 'text' ? e.text || 'Chữ' : e.type === 'sticker' ? STICKERS[e.name]?.name : { rect: 'Khối màu', ellipse: 'Hình tròn', line: 'Đường kẻ', tape: 'Băng keo', thread: 'Đường chỉ' }[e.shape]}</span>{e.locked && <Icon n="lock" size={15} />}</button></li>)}{!pg.els.length && <li className="text-soft">Trang này còn trống.</li>}</ul>}</div></>}
        </aside>
      </div>
      <footer className="flex items-center justify-center gap-2 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]"><button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setStrip(!strip)}><Icon n="grid" size={18} />Các trang</button><IconBtn n="prev" label="Trang trước" disabled={cur === 0} onClick={() => { setCur(cur - 1); setSel(null); }} /><span className="tabular-nums">{cur + 1}/{pages.length}</span><IconBtn n="next" label="Trang sau" disabled={cur >= pages.length - 1} onClick={() => { setCur(cur + 1); setSel(null); }} /></footer>
      {auto && <Auto album={album.templateId} whole={album} name={child?.name} photos={photos} close={() => setAuto(false)} run={async (tpl, ids, keepEdited) => { await patch('albums', album.id, { templateId: tpl }); const i = { ...bookInput(album, tpl), photos: photos.filter((p) => ids.has(p.id)) }; commit(keepEdited ? refreshBook(pages, i) : buildBook(i)); setCur(0); setSel(null); setAuto(false); toast('Đã dàn xong. Không vừa ý thì bấm Hoàn tác.'); }} edited={pages.some((p) => p.edited)} />}
      {view && <Preview pages={pages} view={view} setView={setView} />}
    </div>
  );
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));

function Preview({ pages, view, setView }: { pages: BookPage[]; view: 'phone' | 'laptop' | 'tv'; setView: (v: '' | 'phone' | 'laptop' | 'tv') => void }) {
  const d = { phone: { w: 'min(340px,82vw)', r: '9/18' }, laptop: { w: 'min(980px,90vw)', r: '16/10' }, tv: { w: 'min(980px,90vw)', r: '16/9' } }[view];
  return <Sheet open wide close={() => setView('')} title="Xem trước"><div className="grid justify-items-center gap-5"><Seg label="Thiết bị" value={view} set={setView} options={[['phone', 'Điện thoại'], ['laptop', 'Laptop'], ['tv', 'TV 16:9']]} /><div className="grid content-center overflow-hidden rounded-xl border-[10px] border-[#292724]" style={{ width: d.w, aspectRatio: d.r, background: view === 'tv' ? '#14100D' : 'var(--bg)', color: view === 'tv' ? '#F5EDE3' : undefined }}><BookReader key={view} pages={pages} height={view === 'phone' ? '440px' : 'min(48vh,500px)'} /></div></div></Sheet>;
}
function Auto({ album, whole, name, photos, close, run, edited }: { album: string; whole: Album; name?: string; photos: Photo[]; close: () => void; run: (t: string, ids: Set<string>, keep: boolean) => void; edited: boolean }) {
  const three = useMemo(() => suggestTemplates(whole, photos), [whole, photos]);
  const [tpl, setTpl] = useState(album), [ids, setIds] = useState(new Set(photos.map((p) => p.id))), [keep, setKeep] = useState(edited);
  return <Sheet open wide close={close} title="Thiết kế tự động" foot={<Btn kind="fill" disabled={!ids.size} onClick={async () => { if (edited && !keep && !(await ask('Dàn lại toàn bộ?', 'Các trang bạn đã chỉnh tay sẽ được thay bằng trang mới. Bấm Hoàn tác để lấy lại.', 'Dàn lại toàn bộ'))) return; run(tpl, ids, keep); }}>Dàn trang {ids.size} ảnh</Btn>}><div className="grid gap-5"><div className="field"><span>Ba phương án hợp với bộ ảnh này</span><div className="grid grid-cols-3 gap-4">{three.map((t) => <button key={t} aria-pressed={tpl === t} aria-label={`Chọn mẫu ${tplName(lookOf(t).tp, name)}`} onClick={() => setTpl(t)} className="text-left"><div className="shadow-book" style={{ outline: tpl === t ? '4px solid var(--accent)' : undefined, outlineOffset: 3 }}><FitPage page={coverPage(bookInput(whole, t))} /></div><span className="block pt-2 text-sm">{tplName(lookOf(t).tp, name)}</span></button>)}</div></div><Field label="Hoặc chọn mẫu khác"><select className="input" value={tpl} onChange={(e) => setTpl(e.target.value)}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.group} – {tplName(t, name)}</option>)}</select></Field>{edited && <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Giữ nguyên các trang đã chỉnh hoặc đã khóa</label>}<div><div className="flex justify-between pb-2"><span className="text-soft">Chọn ảnh đưa vào sách</span><button className="underline" onClick={() => setIds(ids.size === photos.length ? new Set() : new Set(photos.map((p) => p.id)))}>{ids.size === photos.length ? 'Bỏ chọn hết' : 'Chọn hết'}</button></div><div className="grid max-h-[46vh] grid-cols-4 gap-2 overflow-auto sm:grid-cols-7">{photos.map((p) => <button key={p.id} aria-pressed={ids.has(p.id)} aria-label="Chọn ảnh" onClick={() => setIds((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}><Img id={p.id} v="thumb" className="aspect-square w-full rounded object-cover" style={{ opacity: ids.has(p.id) ? 1 : 0.3 }} /></button>)}</div></div></div></Sheet>;
}
function Tray({ photos, used, tap }: { photos: Photo[]; used: BookPage[]; tap: (p: Photo) => void }) {
  const u = useMemo(() => new Set(used.flatMap((b) => b.els.flatMap((e) => (e.type === 'photo' && e.photoId ? [e.photoId] : [])))), [used]);
  return <><p className="pb-3 text-sm text-soft">Kéo ảnh vào trang, hoặc chạm để đặt. Ảnh mờ là ảnh đã có trong sách.</p><div className="columns-3 gap-2">{photos.map((p) => <button key={p.id} draggable data-tray={p.id} onDragStart={(e) => e.dataTransfer.setData('text/vtp-photo', p.id)} onClick={() => tap(p)} className="mb-2 block w-full"><Img id={p.id} v="thumb" className="w-full rounded" style={{ aspectRatio: String(ratio(p)), opacity: u.has(p.id) ? 0.5 : 1 }} /></button>)}</div></>;
}
function Texts({ add, look, photo, place }: { add: (e: El) => void; look: ReturnType<typeof lookOf>; photo?: Photo; place?: string }) {
  const { fonts: f, pal } = look, L: [string, () => TextEl][] = [['Tiêu đề', () => T('Tiêu đề', 100, 120, 600, 90, { font: f.d, size: 62, color: pal.ink, align: 'center', lh: 1.2 })], ['Đoạn văn', () => T('Viết điều bạn muốn nhớ ở đây.', 120, 400, 560, 160, { font: f.b, size: 27, color: pal.ink, lh: 1.65 })], ['Chữ viết tay', () => T('Thương con nhiều', 150, 300, 500, 80, { font: 'dancing', size: 56, color: pal.accent, align: 'center', lh: 1.2 })], ['Chú thích nhỏ', () => T('Chú thích', 200, 880, 400, 40, { font: f.b, size: 20, color: pal.soft, align: 'center' })], ['Ngày tháng', () => T(photo?.takenAt ? fmtDate(photo.takenAt, 'long') : fmtDate(new Date().toISOString(), 'long'), 200, 900, 400, 44, { font: f.b, size: 24, color: pal.soft, align: 'center' })], ['Địa điểm', () => T(photo?.place || place || 'Địa điểm', 200, 850, 400, 50, { font: f.d, size: 34, color: pal.ink, align: 'center', lh: 1.2 })]];
  return <div className="grid gap-2">{L.map(([t, mk]) => { const e = mk(); return <button key={t} className="card px-4 py-3 text-left hover:border-accent" onClick={() => add(mk())}><span style={{ fontFamily: FONTS[e.font]!.css, fontSize: Math.min(30, e.size * 0.62), lineHeight: 1.3 }}>{t}</span></button>; })}</div>;
}
function Shapes({ add, accent }: { add: (e: El) => void; accent: string }) {
  const [c, setC] = useState(accent), groups = [...new Set(Object.values(STICKERS).map((s) => s.group))], line = (o: Partial<ShapeEl>) => add({ id: eid(), type: 'shape', shape: 'rect', x: 250, y: 420, w: 300, h: 160, ...o } as ShapeEl);
  return <div className="grid gap-5"><Swatch label="Màu" v={c} set={setC} /><div className="grid grid-cols-2 gap-2"><Btn sm onClick={() => add(TAPE(320, 460, 160, c, -3))}>Băng keo giấy</Btn><Btn sm onClick={() => line({ shape: 'thread', h: 6, stroke: c, sw: 2.5, w: 420, x: 190 })}>Đường chỉ</Btn><Btn sm onClick={() => line({ fill: c })}>Khối màu</Btn><Btn sm onClick={() => line({ shape: 'ellipse', fill: c, h: 300 })}>Hình tròn</Btn><Btn sm onClick={() => line({ shape: 'line', stroke: c, sw: 2, h: 2, w: 420, x: 190 })}>Đường kẻ</Btn><Btn sm onClick={() => line({ stroke: c, sw: 2, w: 700, h: 900, x: 50, y: 50 })}>Khung viền</Btn><Btn sm onClick={() => add({ id: eid(), type: 'photo', photoId: null, x: 220, y: 280, w: 360, h: 420, frame: 'polaroid', cx: 0.5, cy: 0.45, zoom: 1, rot: -3 })}>Khung Polaroid</Btn><Btn sm onClick={() => add({ id: eid(), type: 'photo', photoId: null, x: 150, y: 320, w: 500, h: 360, frame: 'none', cx: 0.5, cy: 0.45, zoom: 1 })}>Khung ảnh trống</Btn></div>
    {groups.map((g) => <div key={g}><h3 className="pb-2 font-sans text-sm text-soft" style={{ fontFamily: 'var(--body)' }}>{g}</h3><div className="grid grid-cols-5 gap-2">{Object.entries(STICKERS).filter(([, s]) => s.group === g).map(([k, s]) => <button key={k} title={s.name} aria-label={s.name} className="aspect-square rounded bg-alt p-1.5 hover:outline hover:outline-2 hover:outline-[var(--accent)]" onClick={() => add(S(k, 340, 440, 120, c, '#F5EDE3'))}><svg viewBox="0 0 100 100" dangerouslySetInnerHTML={{ __html: s.svg(c, '#C6A96B') }} /></button>)}</div></div>)}</div>;
}
function Swatch({ label, v, set }: { label: string; v?: string; set: (c: string) => void }) {
  return <div className="field"><span>{label}</span><div className="flex flex-wrap items-center gap-1.5">{COLORS.map((c) => <button key={c} aria-label={`Màu ${c}`} aria-pressed={v?.toLowerCase() === c.toLowerCase()} onClick={() => set(c)} className="h-8 w-8 rounded-full border border-line" style={{ background: c, outline: v?.toLowerCase() === c.toLowerCase() ? '3px solid var(--accent)' : undefined, outlineOffset: 1 }} />)}<input aria-label={`${label}: màu tự chọn`} type="color" value={/^#[0-9a-f]{6}$/i.test(v ?? '') ? v : '#5a4438'} onChange={(e) => set(e.target.value)} className="h-9 w-11 cursor-pointer rounded border border-line bg-transparent" /></div></div>;
}
function PagePanel({ pg, set, relayout, insert, blank, remove, lock }: { pg: BookPage; set: (f: (p: BookPage) => BookPage) => void; relayout: () => void; insert: (p: BookPage) => void; blank: () => BookPage; remove: () => void; lock: () => void }) {
  const all = useLib((s) => s.m.userTemplates), mine = [...all.values()].filter((t) => !t.deletedAt), [name, setName] = useState('');
  const fresh = (p: BookPage): BookPage => ({ ...p, id: uid(), locked: false, edited: true, els: p.els.map((e) => ({ ...e, id: eid() }) as El) });
  return <div className="grid gap-5"><div className="grid grid-cols-2 gap-2"><Btn sm onClick={relayout} disabled={pg.locked}>Đổi bố cục</Btn><Btn sm icon={pg.locked ? 'unlock' : 'lock'} onClick={lock}>{pg.locked ? 'Mở khóa' : 'Khóa trang'}</Btn><Btn sm onClick={() => insert(fresh(pg))}>Nhân bản</Btn><Btn sm onClick={() => insert(blank())}>Trang trống</Btn><Btn sm kind="danger" onClick={remove}>Xóa trang</Btn></div>
    <Swatch label="Màu nền" v={pg.bg} set={(bg) => set((p) => ({ ...p, bg }))} /><div className="field"><span>Chất giấy</span><div className="flex flex-wrap gap-2">{TEX.map(([k, t]) => <Btn key={k} sm kind={pg.texture === k ? 'fill' : 'line'} onClick={() => set((p) => ({ ...p, texture: k, bg: k === 'kraft' && p.bg !== '#CDB18B' ? '#CDB18B' : p.bg }))}>{t}</Btn>)}</div></div>
    <div className="border-t border-line pt-4"><h3 className="pb-2 text-xl">Mẫu trang của tôi</h3><form className="flex gap-2 pb-3" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; await create('userTemplates', { name: name.trim(), page: { ...fresh(pg), els: pg.els.map((x) => (x.type === 'photo' ? { ...x, photoId: null } : x)) } }); setName(''); toast('Đã lưu mẫu trang'); }}><input aria-label="Tên mẫu" className="input" placeholder="Tên mẫu" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-line btn-sm">Lưu trang này</button></form><div className="grid grid-cols-2 gap-3">{mine.map((t) => <div key={t.id}><button aria-label={`Chèn mẫu ${t.name}`} onClick={() => insert(fresh(t.page))}><PageView page={t.page} width={136} empty /></button><div className="flex items-center justify-between text-sm">{t.name}<IconBtn n="close" label="Xóa mẫu" onClick={() => void trash('userTemplates', t.id)} /></div></div>)}</div></div></div>;
}
function Range({ label, v, min, max, step, set, mark }: { label: string; v: number; min: number; max: number; step: number; set: (v: number, h?: boolean) => void; mark: () => void }) { return <Field label={`${label}: ${Math.round(v * 100) / 100}`}><input type="range" min={min} max={max} step={step} value={v} onPointerDown={mark} onKeyDown={mark} onChange={(e) => set(Number(e.target.value), false)} style={{ accentColor: 'var(--accent)' }} /></Field>; }
function Inspector({ e, set, mark, crop, setCrop, order, align, dup, del, back, pageLocked, edit }: { e: El; set: (p: Partial<El>, h?: boolean) => void; mark: () => void; crop: boolean; setCrop: (v: boolean) => void; order: (d: 'up' | 'dn' | 'top' | 'bot') => void; align: (a: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => void; dup: () => void; del: () => void; back: () => void; pageLocked: boolean; edit: () => void }) {
  const off = !!e.locked || pageLocked;
  return <div className="grid gap-5"><div className="flex items-center justify-between"><h2 className="text-2xl">{{ photo: 'Ảnh', text: 'Chữ', sticker: 'Hình trang trí', shape: 'Hình khối' }[e.type]}</h2><div className="flex"><IconBtn n={e.locked ? 'lock' : 'unlock'} label={e.locked ? 'Mở khóa' : 'Khóa'} disabled={pageLocked} onClick={() => set({ locked: !e.locked })} /><IconBtn n="copy" label="Nhân bản" disabled={off} onClick={dup} /><IconBtn n="trash" label="Xóa khỏi trang" disabled={off} onClick={del} /><IconBtn n="close" label="Xong" onClick={back} /></div></div>
    <fieldset disabled={off} className="grid gap-5">
      {e.type === 'photo' && <><div className="field"><span>Khung</span><div className="flex flex-wrap gap-2">{FRAMES.map(([k, t]) => <Btn key={k} sm kind={e.frame === k ? 'fill' : 'line'} onClick={() => set({ frame: k })}>{t}</Btn>)}</div></div><Btn icon="image" kind={crop ? 'fill' : 'line'} onClick={() => setCrop(!crop)}>{crop ? 'Xong, giữ vị trí này' : 'Dời ảnh trong khung'}</Btn>{crop && <p className="text-sm text-soft">Kéo ảnh để chọn phần muốn giữ. File gốc không thay đổi.</p>}<Range label="Phóng ảnh" v={e.zoom} min={1} max={4} step={0.02} set={(zoom, h) => set({ zoom }, h)} mark={mark} /><Seg label="Cách lấp khung" value={e.fit ?? 'cover'} set={(fit) => set({ fit })} options={[['cover', 'Lấp đầy'], ['contain', 'Thấy trọn ảnh']]} /></>}
      {e.type === 'text' && <><Field label="Nội dung"><textarea className="input" rows={4} defaultValue={e.text} onFocus={mark} onChange={(x) => set({ text: x.target.value }, false)} /></Field><Btn sm onClick={edit}>Sửa ngay trên trang</Btn><Field label="Font chữ"><select className="input" value={e.font} onChange={(x) => set({ font: x.target.value })}>{Object.entries(FONTS).map(([k, f]) => <option key={k} value={k} style={{ fontFamily: f.css }}>{f.name}</option>)}</select></Field><Range label="Cỡ chữ" v={e.size} min={12} max={200} step={1} set={(size, h) => set({ size }, h)} mark={mark} /><Range label="Giãn dòng" v={e.lh ?? 1.45} min={0.9} max={2.4} step={0.05} set={(lh, h) => set({ lh }, h)} mark={mark} /><div className="flex flex-wrap gap-2"><Btn sm kind={(e.weight ?? 400) >= 600 ? 'fill' : 'line'} onClick={() => set({ weight: (e.weight ?? 400) >= 600 ? 400 : 700 })}>Đậm</Btn><Btn sm kind={e.italic ? 'fill' : 'line'} onClick={() => set({ italic: !e.italic })}>Nghiêng</Btn>{(['left', 'center', 'right'] as const).map((a) => <Btn key={a} sm kind={(e.align ?? 'left') === a ? 'fill' : 'line'} onClick={() => set({ align: a })}>{{ left: 'Trái', center: 'Giữa', right: 'Phải' }[a]}</Btn>)}</div><Swatch label="Màu chữ" v={e.color} set={(color) => set({ color })} /></>}
      {e.type === 'sticker' && <><Swatch label="Màu chính" v={e.color} set={(color) => set({ color })} /><Swatch label="Màu phụ" v={e.color2} set={(color2) => set({ color2 })} /></>}
      {e.type === 'shape' && (e.shape === 'line' || e.shape === 'thread' ? <Swatch label="Màu" v={e.stroke} set={(stroke) => set({ stroke })} /> : <><Swatch label="Màu nền" v={e.fill} set={(fill) => set({ fill })} />{e.stroke && <Swatch label="Màu viền" v={e.stroke} set={(stroke) => set({ stroke })} />}{e.shape === 'rect' && <Range label="Bo góc" v={e.radius ?? 0} min={0} max={200} step={2} set={(radius, h) => set({ radius }, h)} mark={mark} />}</>)}
      <Range label="Độ trong suốt" v={e.opacity ?? 1} min={0.05} max={1} step={0.05} set={(opacity, h) => set({ opacity }, h)} mark={mark} /><Range label="Góc xoay" v={e.rot ?? 0} min={-180} max={180} step={1} set={(rot, h) => set({ rot }, h)} mark={mark} />
      <div className="field"><span>Căn chỉnh</span><div className="grid grid-cols-3 gap-2">{([['l', 'Lề trái'], ['c', 'Giữa ngang'], ['r', 'Lề phải'], ['t', 'Lề trên'], ['m', 'Giữa dọc'], ['b', 'Lề dưới']] as const).map(([k, t]) => <Btn key={k} sm onClick={() => align(k)}>{t}</Btn>)}</div></div>
      <div className="field"><span>Thứ tự lớp</span><div className="grid grid-cols-2 gap-2"><Btn sm onClick={() => order('up')}>Lên một lớp</Btn><Btn sm onClick={() => order('dn')}>Xuống một lớp</Btn><Btn sm onClick={() => order('top')}>Trên cùng</Btn><Btn sm onClick={() => order('bot')}>Dưới cùng</Btn></div></div>
    </fieldset></div>;
}
