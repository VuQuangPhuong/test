import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Album, Photo } from '@/core/types';
import { suggestCover } from '@/core/events';
import { ageOf, albumDates, childOf, coverOf, useAlbumPhotos, useLib } from '@/data/lib';
import { canEdit, useCloud, useRole } from '@/data/cloud';
import { pagesOf } from '@/data/books';
import { cloneLayout, movePhotos, addToAlbum, patch, removeFromAlbum, restore, setManualOrder, splitAlbum, trash } from '@/data/repo';
import { moveItem } from '@/core/order';
import { ask, Btn, Empty, Field, IconBtn, LinkBtn, Seg, Sheet, toast, Toggle } from '@/ui/kit';
import { BookReader } from '@/ui/BookReader';
import { Gallery, useSelection } from '@/ui/Gallery';
import { Story } from '@/ui/Story';
import { Img } from '@/ui/media';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfAlbums, itemsOfPhotos, play } from '@/ui/player';
import { TEMPLATES, tplName } from '@/themes/templates';
import { NewAlbum, PRIVACY } from './Albums';
import { ShareSheet } from './Share';
import { ExportSheet } from './Export';
import { WriterSheet } from './Writer';

type View = 'sach' | 'chuyen' | 'anh';
export function AlbumPage() {
  const { id } = useParams(), nav = useNavigate(), [q, setQ] = useSearchParams();
  const a = useLib((s) => (id ? s.m.albums.get(id) : undefined)), albums = useLib((s) => s.albums), book = useLib((s) => (id ? s.books.get(id) : undefined)), evs = useLib((s) => s.events), edit = canEdit(useRole());
  const photos = useAlbumPhotos(id);
  const v = (q.get('xem') as View) || 'sach';
  const pages = useMemo(() => { void book; void evs; void photos; return a ? pagesOf(a) : []; }, [a, photos, book, evs]);
  const evMap = useMemo(() => new Map(evs.filter((e) => e.confirmed || e.note).map((e) => [e.id, { title: e.confirmed ? e.title : '', note: e.note }])), [evs]);
  const sel = useSelection(photos);
  const [sheet, setSheet] = useState<'' | 'info' | 'share' | 'export' | 'move' | 'copy' | 'sort' | 'child' | 'write'>('');
  if (!a || a.deletedAt) return <Empty title="Album này không còn ở đây" action={<LinkBtn to="/album">Về danh sách album</LinkBtn>}>Có thể album đã được đưa vào thùng rác hoặc bạn không còn quyền xem.</Empty>;
  const kids = albums.filter((b) => b.parentId === a.id), parent = albums.find((b) => b.id === a.parentId), child = childOf(a);
  const ids = [...sel.ids], done = (t: string) => { sel.clear(); setSheet(''); toast(t); };
  return (
    <div className="wrap page-pad !pt-6">
      <nav aria-label="Đường dẫn" className="pb-2 text-soft"><Link to="/album" className="hover:underline">Album</Link>{parent && <> / <Link to={`/album/${parent.id}`} className="hover:underline">{parent.title}</Link></>}</nav>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-5"><div className="min-w-[min(100%,300px)] max-w-3xl flex-1"><h1 className="text-[clamp(2.1rem,4vw,3.1rem)]">{a.title}</h1><p className="pt-2 text-soft">{[a.place, albumDates(a), photos.length ? `${photos.length} ảnh` : ''].filter(Boolean).join('  ·  ')}</p></div>
        <div className="flex flex-wrap gap-x-1 gap-y-2 sm:gap-2">{photos.length > 0 && <Btn kind="fill" icon="play" className="max-sm:!px-4" onClick={() => play(itemsOfAlbums([a.id]), a.title)}>Trình chiếu</Btn>}{edit && <><Btn icon="share" className="max-sm:!px-4" onClick={() => setSheet('share')}>Chia sẻ</Btn><IconBtn n="edit" label="Sửa thông tin album" onClick={() => setSheet('info')} /><IconBtn n="down" label="Tải về, in sách" onClick={() => setSheet('export')} /></>}</div></header>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4"><Seg<View> label="Cách xem" value={v} set={(x) => setQ({ xem: x }, { replace: true })} options={[['sach', 'Lật sách'], ['chuyen', 'Kể chuyện'], ['anh', 'Thư viện']]} />
        {edit && <div className="flex flex-wrap gap-2"><LinkBtn sm to={`/them?album=${a.id}`} icon="plus">Thêm ảnh</LinkBtn>{v !== 'anh' && photos.length > 0 && <LinkBtn sm to={`/studio/${a.id}`} icon="wand">Thiết kế trong Studio</LinkBtn>}{v === 'chuyen' && <Btn sm icon="text" onClick={() => setSheet('write')}>Viết nhật ký</Btn>}{v === 'anh' && photos.length > 1 && <><Btn sm onClick={() => (sel.on ? sel.clear() : sel.start())}>{sel.on ? 'Thôi chọn' : 'Chọn ảnh'}</Btn><Btn sm onClick={() => setSheet('sort')}>Sắp xếp</Btn></>}</div>}</div>

      {kids.length > 0 && <div className="mb-8 flex flex-wrap gap-3">{kids.map((k) => <Link key={k.id} to={`/album/${k.id}`} className="card flex items-center gap-3 py-2 pl-2 pr-5"><Img id={coverOf(k)} v="thumb" className="h-12 w-12 object-cover" style={{ borderRadius: 'calc(var(--r)*.6)' }} />{k.title}</Link>)}</div>}

      {!photos.length ? <Empty title="Trang đầu tiên còn trống" action={edit ? <LinkBtn to={`/them?album=${a.id}`} kind="fill" icon="plus">Thêm ảnh vào album</LinkBtn> : undefined}>{edit ? 'Thêm vài tấm ảnh, cuốn sách sẽ tự dàn trang theo ngày chụp.' : 'Album này chưa có ảnh.'}</Empty>
        : v === 'sach' ? <><BookReader key={a.id} pages={pages} />{edit && <TemplateBar a={a} name={child?.name} edited={!!book} />}</>
        : v === 'chuyen' ? <Story d={{ title: a.title, intro: a.intro || a.description, journal: a.journal, outro: a.outro }} photos={photos} open={(p) => openPhoto(p, photos)} age={a.childId ? (p) => ageOf(p, child) : undefined} events={evMap} />
        : <Gallery photos={photos} sel={sel} open={(p) => openPhoto(p, photos)} />}

      {sel.on && <div className="fixed inset-x-0 bottom-[calc(var(--nav)+14px)] z-30 mx-auto flex w-fit max-w-[96vw] flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-paper p-3 shadow-xl"><span className="px-2 tabular-nums">{ids.length} ảnh</span><Btn sm onClick={sel.all}>Chọn hết</Btn>{ids.length > 0 && <><Btn sm icon="play" onClick={() => play(itemsOfPhotos(photos.filter((p) => sel.ids.has(p.id))))}>Chiếu</Btn><Btn sm onClick={() => setSheet('copy')}>Thêm vào album khác</Btn><Btn sm onClick={() => setSheet('move')}>Chuyển đi</Btn><Btn sm onClick={async () => { const t = `${a.title} (tách)`; const n = await splitAlbum(a.id, ids, t); done('Đã tách thành album mới'); nav(`/album/${n.id}`); }}>Tách album</Btn>{ids.length === 1 && <Btn sm onClick={() => { void patch('albums', a.id, { coverPhotoId: ids[0] }); done('Đã đổi ảnh bìa'); }}>Làm ảnh bìa</Btn>}<Btn sm kind="danger" onClick={() => { void removeFromAlbum(a.id, ids); done(`Đã gỡ ${ids.length} ảnh khỏi album. Ảnh vẫn còn trong thư viện.`); }}>Gỡ khỏi album</Btn></>}<IconBtn n="close" label="Thôi chọn" onClick={sel.clear} /></div>}

      {(sheet === 'move' || sheet === 'copy') && <PickAlbum title={sheet === 'move' ? 'Chuyển ảnh tới' : 'Thêm ảnh vào'} skip={a.id} close={() => setSheet('')} pick={async (t) => { if (sheet === 'move') await movePhotos(a.id, t.id, ids); else await addToAlbum(t.id, ids); done(`${sheet === 'move' ? 'Đã chuyển' : 'Đã thêm'} ${ids.length} ảnh vào “${t.title}”`); }} />}
      {sheet === 'info' && <InfoSheet a={a} photos={photos} close={() => setSheet('')} child={() => setSheet('child')} write={() => setSheet('write')} />}
      {sheet === 'sort' && <SortSheet a={a} photos={photos} close={() => setSheet('')} />}
      {sheet === 'share' && <ShareSheet albumIds={[a.id]} title={a.title} close={() => setSheet('')} />}
      {sheet === 'export' && <ExportSheet a={a} close={() => setSheet('')} />}
      {sheet === 'write' && <WriterSheet album={a} close={() => setSheet('')} />}
      {sheet === 'child' && <NewAlbum parentId={a.id} close={() => setSheet('')} />}
      <Comments albumId={a.id} />
    </div>
  );
}
function TemplateBar({ a, name, edited }: { a: Album; name?: string; edited: boolean }) {
  return <div className="mx-auto mt-6 flex max-w-xl flex-wrap items-center justify-center gap-3"><label className="flex items-center gap-3">Phong cách<select className="input !w-auto" value={a.templateId} onChange={async (e) => { const t = e.target.value; if (edited && !(await ask('Đổi phong cách?', 'Những trang bạn đã chỉnh tay sẽ giữ nguyên. Các trang tự dàn sẽ chuyển sang phong cách mới.', 'Đổi phong cách'))) return; await patch('albums', a.id, { templateId: t }); }}>{TEMPLATES.map((x) => <option key={x.id} value={x.id}>{tplName(x, name)}</option>)}</select></label><Link to={`/sang-tao?album=${a.id}`} className="underline underline-offset-4">Xem mẫu với ảnh của album này</Link></div>;
}
export function PickAlbum({ title, skip, close, pick }: { title: string; skip?: string; close: () => void; pick: (a: Album) => void }) {
  const albums = useLib((s) => s.albums).filter((a) => a.id !== skip); const [make, setMake] = useState(false);
  if (make) return <NewAlbum close={() => setMake(false)} done={pick} />;
  return <Sheet open close={close} title={title} foot={<Btn icon="plus" onClick={() => setMake(true)}>Tạo album mới</Btn>}><div className="grid gap-1">{albums.map((a) => <button key={a.id} onClick={() => pick(a)} className="flex items-center gap-4 rounded-lg p-2 text-left hover:bg-alt"><Img id={coverOf(a)} v="thumb" className="h-14 w-14 rounded object-cover" /><span>{a.title}</span></button>)}{!albums.length && <p className="py-6 text-soft">Chưa có album nào khác.</p>}</div></Sheet>;
}
function SortSheet({ a, photos, close }: { a: Album; photos: Photo[]; close: () => void }) {
  const [l, setL] = useState(photos), [d, setD] = useState<number | null>(null);
  const mv = (f: number, t: number) => setL((x) => (t < 0 || t >= x.length ? x : moveItem(x, f, t)));
  return (
    <Sheet open wide close={close} title="Sắp xếp ảnh" foot={<><Btn onClick={async () => { await patch('albums', a.id, { sortMode: 'time' }); close(); toast('Album xếp theo ngày chụp'); }}>Theo ngày chụp</Btn><Btn kind="fill" onClick={async () => { await setManualOrder(a.id, l.map((p) => p.id)); close(); toast('Đã lưu thứ tự. Ảnh thêm sau sẽ tự chèn đúng ngày, không xáo trộn phần bạn đã xếp.'); }}>Lưu thứ tự này</Btn></>}>
      <p className="pb-4 text-soft">Kéo thả để đổi chỗ, hoặc dùng hai mũi tên dưới mỗi ảnh.</p>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">{l.map((p, i) => <li key={p.id} draggable onDragStart={() => setD(i)} onDragOver={(e) => { e.preventDefault(); if (d !== null && d !== i) { mv(d, i); setD(i); } }} onDragEnd={() => setD(null)} style={{ opacity: d === i ? 0.4 : 1 }}><Img id={p.id} v="thumb" className="aspect-square w-full cursor-grab rounded object-cover" /><div className="flex items-center justify-between text-sm"><IconBtn n="prev" label="Đưa lên trước" onClick={() => mv(i, i - 1)} />{i + 1}<IconBtn n="next" label="Đưa ra sau" onClick={() => mv(i, i + 1)} /></div></li>)}</ul>
    </Sheet>
  );
}
function InfoSheet({ a, photos, close, child, write }: { a: Album; photos: Photo[]; close: () => void; child: () => void; write: () => void }) {
  const nav = useNavigate(), albums = useLib((s) => s.albums), children = useLib((s) => s.children), role = useRole();
  const [f, setF] = useState(a);
  const set = <K extends keyof Album>(k: K, v: Album[K]) => setF((x) => ({ ...x, [k]: v }));
  const T = (k: 'title' | 'place' | 'participants', l: string, h?: string) => <Field label={l} hint={h}><input className="input" value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></Field>;
  const A = (k: 'description' | 'intro' | 'journal' | 'outro', l: string, r: number) => <Field label={l}><textarea className="input" rows={r} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></Field>;
  const save = async () => { const { id: _i, createdAt: _c, updatedAt: _u, rev: _r, ...p } = f; void _i; void _c; void _u; void _r; await patch('albums', a.id, p); close(); toast('Đã lưu album'); };
  const inside = new Set<string>(); { let more = [a.id]; while (more.length) { more.forEach((m) => inside.add(m)); more = albums.filter((b) => b.parentId && more.includes(b.parentId) && !inside.has(b.id)).map((b) => b.id); } }
  const sug = suggestCover(photos);
  return (
    <Sheet open wide close={close} title="Thông tin album" foot={<><Btn onClick={close}>Thôi</Btn><Btn kind="fill" disabled={!f.title.trim()} onClick={save}>Lưu album</Btn></>}>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="grid content-start gap-4">{T('title', 'Tên album')}<div className="grid grid-cols-2 gap-3"><Field label="Ngày bắt đầu"><input type="date" className="input" value={f.startDate ?? ''} onChange={(e) => set('startDate', e.target.value)} /></Field><Field label="Ngày kết thúc"><input type="date" className="input" value={f.endDate ?? ''} onChange={(e) => set('endDate', e.target.value)} /></Field></div>{T('place', 'Địa điểm')}{T('participants', 'Người tham gia')}
          <Field label="Thẻ chủ đề" hint="Cách nhau bằng dấu phẩy. “du lịch”, “đại gia đình” sẽ hiện ở trang chủ."><input className="input" defaultValue={a.tags.join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))} /></Field>
          <div className="field"><span>Ảnh bìa</span><div className="flex gap-2 overflow-x-auto pb-1">{[...(sug ? [sug] : []), ...photos.filter((p) => p.id !== sug?.id)].slice(0, 40).map((p) => <button key={p.id} aria-pressed={f.coverPhotoId === p.id} aria-label="Chọn làm ảnh bìa" onClick={() => set('coverPhotoId', p.id)} className="relative flex-none"><Img id={p.id} v="thumb" className="h-20 w-20 rounded object-cover" style={{ outline: f.coverPhotoId === p.id ? '3px solid var(--accent)' : undefined, outlineOffset: -3 }} />{p.id === sug?.id && <span className="absolute inset-x-0 bottom-0 bg-black/60 text-xs text-white">Gợi ý</span>}</button>)}</div></div>
          <Field label="Nằm trong album"><select className="input" value={f.parentId ?? ''} onChange={(e) => set('parentId', e.target.value || null)}><option value="">Không, đứng riêng</option>{albums.filter((b) => !inside.has(b.id)).map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
          <Field label="Hành trình của" hint="Chọn để chia chương và ghi tuổi theo ngày sinh."><select className="input" value={f.childId ?? ''} onChange={(e) => set('childId', e.target.value || null)}><option value="">Không gắn với hồ sơ con</option>{children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        </div>
        <div className="grid content-start gap-4"><div className="flex items-center justify-between"><span className="text-soft">Lời kể trong sách</span><Btn sm kind="ghost" icon="wand" onClick={async () => { await save(); write(); }}>Gợi ý viết</Btn></div>{A('intro', 'Lời mở đầu', 4)}{A('journal', 'Nhật ký', 7)}{A('outro', 'Lời kết', 3)}{A('description', 'Mô tả ngắn', 2)}
          <Field label="Ai được xem" hint={role !== 'owner' ? 'Chỉ chủ sở hữu đổi được mục này.' : undefined}><select disabled={role !== 'owner'} className="input" value={f.privacy} onChange={(e) => set('privacy', e.target.value as Album['privacy'])}>{Object.entries(PRIVACY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
          <div><Toggle label="Đã hoàn thiện" hint="Gia đình chỉ thấy album khi bật mục này." on={f.status === 'published'} set={(v) => set('status', v ? 'published' : 'draft')} /><Toggle label="Yêu thích" on={f.favorite} set={(v) => set('favorite', v)} /><Toggle label="Ẩn album" hint="Không hiện ở trang chủ và trình chiếu chung." on={f.hidden} set={(v) => set('hidden', v)} /></div></div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5"><Btn sm onClick={child}>Tạo album con</Btn><Btn sm onClick={async () => { const n = await cloneLayout(a.id); close(); nav(`/album/${n.id}`); toast('Đã nhân bản bố cục'); }}>Nhân bản bố cục</Btn><Btn sm kind="danger" icon="trash" onClick={async () => { if (!(await ask('Xóa album?', `“${a.title}” sẽ vào thùng rác và khôi phục được trong 30 ngày. Ảnh bên trong vẫn còn trong thư viện.`, 'Xóa album', true))) return; await trash('albums', a.id); close(); nav('/album'); toast('Đã đưa album vào thùng rác', { act: { label: 'Hoàn tác', run: () => void restore('albums', a.id) } }); }}>Xóa album</Btn></div>
    </Sheet>
  );
}
function Comments({ albumId }: { albumId: string }) {
  const m = useCloud((s) => s.member), [open, setOpen] = useState(false), [l, setL] = useState<{ id: string; author: string; body: string; created_at: string; user_id: string | null }[]>([]), [t, setT] = useState('');
  if (!m) return null;
  const load = async () => { const { sb } = await import('@/data/cloud'); const { data } = await sb()!.from('comments').select('id,author,body,created_at,user_id').eq('album_id', albumId).order('created_at', { ascending: false }); setL(data ?? []); };
  if (!open) return <div className="pt-14 text-center"><Btn kind="ghost" icon="chat" onClick={() => { setOpen(true); void load(); }}>Lời nhắn của người thân</Btn></div>;
  return (
    <section className="mx-auto max-w-2xl pt-14"><h2 className="pb-4 text-3xl">Lời nhắn của người thân</h2><form className="flex gap-2 pb-6" onSubmit={async (e) => { e.preventDefault(); if (!t.trim()) return; const { sb } = await import('@/data/cloud'); const { error } = await sb()!.from('comments').insert({ family_id: m.family_id, album_id: albumId, user_id: m.user_id, author: m.display_name || 'Gia đình', body: t.trim() }); if (error) toast('Chưa gửi được lời nhắn. Kiểm tra mạng rồi thử lại.', { bad: true }); else { setT(''); void load(); } }}><input className="input" aria-label="Lời nhắn" placeholder="Viết lời nhắn" maxLength={1000} value={t} onChange={(e) => setT(e.target.value)} /><button className="btn btn-fill">Gửi</button></form>
      <ul className="grid gap-4">{l.map((c) => <li key={c.id} className="flex justify-between gap-3 border-b border-line pb-3"><div><b className="font-semibold">{c.author}</b> <span className="text-sm text-soft">{new Date(c.created_at).toLocaleDateString('vi-VN')}</span><p>{c.body}</p></div>{(m.role === 'owner' || c.user_id === m.user_id) && <IconBtn n="trash" label="Xóa lời nhắn" onClick={async () => { const { sb } = await import('@/data/cloud'); await sb()!.from('comments').delete().eq('id', c.id); void load(); }} />}</li>)}{!l.length && <li className="text-soft">Chưa có lời nhắn nào.</li>}</ul></section>
  );
}
