import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Album } from '@/core/types';
import { useLib } from '@/data/lib';
import { canEdit, useRole } from '@/data/cloud';
import { coverPageOf } from '@/data/books';
import { create, mergeAlbums, newAlbum, patch, patchMany } from '@/data/repo';
import { moveItem } from '@/core/order';
import { ask, Btn, Empty, Field, Seg, Sheet, toast } from '@/ui/kit';
import { FitPage } from '@/ui/PageView';
import { Icon } from '@/ui/icons';
import { TEMPLATES, tplName } from '@/themes/templates';
import { itemsOfAlbums, play } from '@/ui/player';

export const PRIVACY: Record<Album['privacy'], string> = { private: 'Chỉ mình tôi', family: 'Gia đình được mời', link: 'Người có đường link', link_pin: 'Có đường link và mã PIN', public: 'Công khai' };

export function Albums() {
  const albums = useLib((s) => s.albums), links = useLib((s) => s.links), books = useLib((s) => s.books), edit = canEdit(useRole());
  void books;
  const [f, setF] = useState<'all' | 'fav' | 'hidden'>('all'), [q, setQ] = useState(''), [make, setMake] = useState(false), [pick, setPick] = useState<string[] | null>(null), [drag, setDrag] = useState<string | null>(null);
  const list = albums.filter((a) => (f === 'hidden' ? a.hidden : !a.hidden) && (f !== 'fav' || a.favorite) && (!q || (a.title + ' ' + (a.place ?? '') + a.tags.join(' ')).toLowerCase().includes(q.toLowerCase())));
  const roots = q || f !== 'all' ? list : list.filter((a) => !a.parentId || !albums.some((b) => b.id === a.parentId));
  const drop = (to: string) => { if (!drag || drag === to) return; const ids = roots.map((a) => a.id); void patchMany('albums', moveItem(ids, ids.indexOf(drag), ids.indexOf(to)).map((id, i) => [id, { order: i + 1 }])); setDrag(null); };
  const merge = async () => { const [t, ...o] = pick!; const a = albums.find((x) => x.id === t)!; if (await ask('Gộp các album đã chọn?', `Ảnh của ${o.length} album sẽ chuyển vào “${a.title}”. Các album còn lại được đưa vào thùng rác, khôi phục được trong 30 ngày.`, 'Gộp album')) { await mergeAlbums(t!, o); setPick(null); toast('Đã gộp album'); } };
  return (
    <div className="wrap page-pad">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-8"><h1 className="text-[clamp(2.4rem,5.4vw,4.2rem)]">Album</h1>{edit && <div className="flex flex-wrap gap-2">{albums.length > 1 && <Btn sm onClick={() => setPick(pick ? null : [])}>{pick ? 'Thôi chọn' : 'Chọn nhiều album'}</Btn>}<Btn sm kind="fill" icon="plus" onClick={() => setMake(true)}>Tạo album</Btn></div>}</div>
      <div className="flex flex-wrap items-center gap-3 pb-8"><Seg label="Lọc album" value={f} set={setF} options={[['all', 'Tất cả'], ['fav', 'Yêu thích'], ...(edit ? [['hidden', 'Đang ẩn'] as ['hidden', string]] : [])]} /><input className="input !w-64" type="search" placeholder="Tìm tên, địa điểm, thẻ" aria-label="Tìm album" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!roots.length ? <Empty title={f === 'hidden' ? 'Không có album nào đang ẩn' : q ? 'Không tìm thấy album' : 'Chưa có album nào'} action={edit && f === 'all' && !q ? <Btn kind="fill" onClick={() => setMake(true)}>Tạo album đầu tiên</Btn> : undefined} /> : (
        <ul className="grid grid-cols-2 gap-x-[clamp(16px,2.6vw,36px)] gap-y-10 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {roots.map((a) => { const n = links.get(a.id)?.length ?? 0, kids = albums.filter((b) => b.parentId === a.id && !b.hidden).length, on = pick?.includes(a.id); return (
            <li key={a.id} draggable={edit && !pick} onDragStart={() => setDrag(a.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(a.id)} style={{ opacity: drag === a.id ? 0.45 : 1 }}>
              <Link to={`/album/${a.id}`} onClick={(e) => { if (pick) { e.preventDefault(); setPick(on ? pick.filter((x) => x !== a.id) : [...pick, a.id]); } }} aria-label={a.title} className="block">
                <div className={`spine shadow-book overflow-hidden rounded-r-[4px] ${on ? 'outline outline-4 outline-offset-4 outline-[var(--accent)]' : ''}`}><FitPage page={coverPageOf(a)} />{on && <span className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full bg-fill text-onfill">{pick!.indexOf(a.id) + 1}</span>}</div>
              </Link>
              <div className="flex items-start justify-between gap-2 pt-4"><div className="min-w-0"><h2 className="font-sans text-[1rem] font-medium leading-snug" style={{ fontFamily: 'var(--body)' }}>{a.title}</h2><p className="text-sm text-soft">{n ? `${n} ảnh` : 'Chưa có ảnh'}{kids > 0 && ` · ${kids} album con`}{a.privacy !== 'private' && ` · ${a.status === 'draft' ? 'bản nháp' : PRIVACY[a.privacy].toLowerCase()}`}</p></div>
                {edit && <button className={`icon-btn -mr-2 -mt-2 ${a.favorite ? 'text-accent' : 'text-soft'}`} aria-label={a.favorite ? 'Bỏ yêu thích' : 'Yêu thích'} aria-pressed={a.favorite} onClick={() => void patch('albums', a.id, { favorite: !a.favorite })}><Icon n="heart" size={20} fill={a.favorite} /></button>}</div>
            </li>); })}
        </ul>
      )}
      {pick && pick.length > 0 && <div className="fixed inset-x-0 bottom-[calc(var(--nav)+16px)] z-30 mx-auto flex w-fit max-w-[94vw] flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-paper p-3 shadow-xl"><span className="px-2">{pick.length} album</span><Btn sm icon="play" onClick={() => play(itemsOfAlbums(pick), 'Nhiều album')}>Trình chiếu</Btn>{edit && pick.length > 1 && <Btn sm onClick={merge}>Gộp vào album số 1</Btn>}</div>}
      {make && <NewAlbum close={() => setMake(false)} />}
    </div>
  );
}
export function NewAlbum({ close, done, parentId }: { close: () => void; done?: (a: Album) => void; parentId?: string }) {
  const nav = useNavigate(), child = useLib((s) => s.children[0]);
  const [t, setT] = useState(''), [tpl, setTpl] = useState('little-family');
  const go = async () => { const a = await create('albums', newAlbum({ title: t.trim(), templateId: tpl, parentId: parentId ?? null })); close(); if (done) done(a); else nav(`/album/${a.id}`); };
  return (
    <Sheet open close={close} title="Tạo album" foot={<Btn kind="fill" disabled={!t.trim()} onClick={go}>Tạo album</Btn>}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (t.trim()) void go(); }}><Field label="Tên album"><input autoFocus className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder="Ví dụ: Một chiều ở nhà Ngoại" /></Field><Field label="Mẫu thiết kế" hint="Đổi lại lúc nào cũng được. Album mới luôn ở chế độ chỉ mình bạn xem."><select className="input" value={tpl} onChange={(e) => setTpl(e.target.value)}>{TEMPLATES.map((x) => <option key={x.id} value={x.id}>{x.group} – {tplName(x, child?.name)}</option>)}</select></Field></form>
    </Sheet>
  );
}
