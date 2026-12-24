import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Photo } from '@/core/types';
import { fmtDate, fmtRange, ymd } from '@/core/dates';
import { ageAt } from '@/core/age';
import { clusterEvents, type EventSuggestion } from '@/core/events';
import { ageOf, useLib } from '@/data/lib';
import { canEdit, useRole } from '@/data/cloud';
import { addToAlbum, create, newAlbum, patch, patchMany } from '@/data/repo';
import { Btn, Empty, Field, IconBtn, LinkBtn, Seg, Sheet, toast } from '@/ui/kit';
import { justify, type Row, useWidth, VirtualRows } from '@/ui/Gallery';
import { Img } from '@/ui/media';
import { openPhoto } from '@/ui/Lightbox';
import { itemsOfPhotos, play } from '@/ui/player';
import { useVisiblePhotos } from './Home';

type By = 'day' | 'month' | 'year' | 'event' | 'place' | 'person' | 'age';
export function Timeline() {
  const all = useVisiblePhotos(), events = useLib((s) => s.m.events), evs = useLib((s) => s.events), people = useLib((s) => s.people), child = useLib((s) => s.children[0]), edit = canEdit(useRole());
  const [q, setQ] = useSearchParams(), by = (q.get('theo') as By) || 'day', asc = q.get('chieu') === 'cu', year = q.get('nam') ?? '', who = q.get('ai') ?? '';
  const put = (o: Record<string, string>) => setQ((x) => { Object.entries(o).forEach(([k, v]) => (v ? x.set(k, v) : x.delete(k))); return x; }, { replace: true });
  const [ref, w] = useWidth<HTMLDivElement>(), [sug, setSug] = useState(false), [ev, setEv] = useState<string | null>(null);
  const years = useMemo(() => [...new Set(all.map((p) => p.takenAt.slice(0, 4)).filter(Boolean))].sort().reverse(), [all]);
  const list = useMemo(() => { let l = all; if (year) l = l.filter((p) => p.takenAt.startsWith(year)); if (who) l = l.filter((p) => p.peopleIds.includes(who)); if (asc) return l; const d = l.filter((p) => p.takenAt).reverse(); return [...d, ...l.filter((p) => !p.takenAt)]; }, [all, asc, year, who]);
  const rows = useMemo<Row[]>(() => {
    if (!w) return [];
    void evs;
    const target = by === 'year' ? (w < 600 ? 74 : 110) : by === 'month' ? (w < 600 ? 104 : 160) : w < 600 ? 160 : 230;
    const key = (p: Photo): string => {
      if (by === 'place') return p.place || '';
      if (by === 'person') return p.peopleIds.map((x) => people.find((y) => y.id === x)?.name).filter(Boolean).join(', ');
      if (by === 'age') { if (!child?.birthDate || !p.takenAt) return ''; const a = ageAt(child.birthDate, p.takenAt); return a.before ? 'Trước ngày con đến' : a.years ? `${a.years} tuổi` : a.months ? `${a.months} tháng tuổi` : 'Tháng đầu tiên'; }
      if (by === 'year') return p.takenAt.slice(0, 4); if (by === 'month') return p.takenAt.slice(0, 7); if (by === 'event') return p.eventId && events.get(p.eventId) && !events.get(p.eventId)!.deletedAt ? p.eventId : ymd(p.takenAt); return ymd(p.takenAt) + '|' + (p.eventId ?? '');
    };
    const groups = new Map<string, Photo[]>();
    for (const p of list) { const k = key(p), g = groups.get(k); if (g) g.push(p); else groups.set(k, [p]); }
    const out: Row[] = []; let ly = '', lm = '', le = '';
    const ordered = by === 'place' ? [...groups].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || b[1].length - a[1].length) : [...groups];
    for (const [k, ps] of ordered) {
      const p = ps[0]!, y = p.takenAt.slice(0, 4), m = p.takenAt.slice(0, 7), e = p.eventId ? events.get(p.eventId) : undefined, dated = ['day', 'month', 'year', 'event'].includes(by);
      if (dated && y !== ly && y) { out.push({ kind: 'head', key: 'y' + y + k, h: 118, node: <div className="flex h-full items-end gap-5 pb-4"><Link to={`/nam/${y}`} className="font-display text-[clamp(3.2rem,8vw,5.4rem)] leading-[.8] hover:underline hover:decoration-[var(--thread)] hover:underline-offset-8">{y}</Link><hr className="thread mb-1 flex-1" /></div> }); lm = ''; }
      if (by === 'day' && m !== lm && m) out.push({ kind: 'head', key: 'm' + m + k, h: 62, node: <h2 className="flex h-full items-end pb-2 text-3xl">Tháng {Number(m.slice(5))}</h2> });
      ly = y; lm = m;
      const isEv = by === 'event' && !!e && k === e.id;
      if (by !== 'year') {
        const head = by === 'day' ? (p.takenAt ? fmtDate(p.takenAt, 'full') : 'Chưa rõ ngày') : by === 'month' ? (p.takenAt ? `Tháng ${Number(m.slice(5))}` : 'Chưa rõ ngày') : by === 'event' ? (isEv ? e.title : p.takenAt ? fmtDate(p.takenAt, 'full') : 'Chưa rõ ngày') : k || { place: 'Chưa ghi địa điểm', person: 'Chưa gắn thẻ ai', age: 'Chưa tính được tuổi' }[by as 'place'];
        const showEv = by === 'day' && e && !e.deletedAt && le !== e.id; if (e) le = e.id;
        out.push({ kind: 'head', key: 'h' + k + p.id, h: showEv ? 84 : 50, node: <div className="flex h-full items-end justify-between gap-3 pb-2"><div className="min-w-0">{showEv && <button className="block max-w-full truncate font-display text-2xl leading-tight" onClick={() => edit && setEv(e.id)}>{e.title}</button>}<h3 className="truncate font-sans text-[1rem] font-normal" style={{ fontFamily: 'var(--body)' }}><span className={by === 'day' ? '' : 'font-medium'}>{head}</span><span className="text-soft">{[isEv ? fmtRange(e.startAt, e.endAt) : '', ['day', 'event'].includes(by) ? (e?.place ?? p.place) : '', by === 'day' ? ageOf(p) : '', p.takenGuessed && p.takenAt && by === 'day' ? 'ngày đoán' : ''].filter(Boolean).map((x) => `  ·  ${x}`).join('')}</span></h3></div><div className="flex flex-none">{isEv && edit && <IconBtn n="edit" label="Sửa sự kiện" onClick={() => setEv(e.id)} />}<IconBtn n="play" label="Trình chiếu nhóm này" onClick={() => play(itemsOfPhotos(ps))} /></div></div> });
      }
      out.push(...justify(ps, w, target, 6, k));
    }
    return out;
  }, [list, w, by, events, evs, people, child, edit]);
  if (!all.length) return <Empty title="Dòng thời gian bắt đầu từ bức ảnh đầu tiên" action={edit ? <LinkBtn to="/them" kind="fill" icon="plus">Thêm ảnh</LinkBtn> : undefined}>Ảnh cũ thêm sau cũng tự về đúng năm, đúng tháng của nó.</Empty>;
  return (
    <div className="wrap page-pad">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6"><h1 className="text-[clamp(2.4rem,5.4vw,4.2rem)]">Dòng thời gian</h1><div className="flex flex-wrap gap-2"><LinkBtn sm to="/so-sanh" icon="split">Trước đây và bây giờ</LinkBtn>{edit && <Btn sm icon="wand" onClick={() => setSug(true)}>Gợi ý sự kiện</Btn>}</div></div>
      <div className="flex flex-wrap items-center gap-3 pb-2"><Seg<By> label="Xem theo" value={by} set={(v) => put({ theo: v === 'day' ? '' : v })} options={[['day', 'Ngày'], ['month', 'Tháng'], ['year', 'Năm'], ['event', 'Sự kiện'], ['place', 'Địa điểm'], ...(people.length ? [['person', 'Thành viên'] as [By, string]] : []), ...(child ? [['age', 'Tuổi của con'] as [By, string]] : [])]} />
        <select aria-label="Năm" className="input !w-auto" value={year} onChange={(e) => put({ nam: e.target.value })}><option value="">Mọi năm</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        {people.length > 0 && <select aria-label="Có ai trong ảnh" className="input !w-auto" value={who} onChange={(e) => put({ ai: e.target.value })}><option value="">Mọi người</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <Btn sm onClick={() => put({ chieu: asc ? '' : 'cu' })} icon={asc ? 'dn' : 'up'}>{asc ? 'Từ xưa đến nay' : 'Từ nay về trước'}</Btn></div>
      <div ref={ref}>{w > 0 && <VirtualRows rows={rows} open={(p) => openPhoto(p, list)} />}</div>
      {sug && <Suggest close={() => setSug(false)} />}{ev && <EventSheet id={ev} close={() => setEv(null)} />}
    </div>
  );
}
function EventSheet({ id, close }: { id: string; close: () => void }) {
  const e = useLib((s) => s.m.events.get(id)), photos = useLib((s) => s.photos);
  const [f, setF] = useState({ title: e?.title ?? '', place: e?.place ?? '', note: e?.note ?? '' });
  if (!e) return null;
  return <Sheet open close={close} title="Sự kiện" foot={<><Btn kind="danger" onClick={async () => { await patchMany('photos', photos.filter((p) => p.eventId === id).map((p) => [p.id, { eventId: null }])); await patch('events', id, { deletedAt: Date.now() }); close(); toast('Đã bỏ nhóm sự kiện. Ảnh vẫn giữ nguyên.'); }}>Bỏ nhóm này</Btn><Btn kind="fill" onClick={async () => { await patch('events', id, { ...f, confirmed: true }); close(); toast('Đã lưu sự kiện'); }}>Lưu sự kiện</Btn></>}><div className="grid gap-4"><Field label="Tên sự kiện"><input className="input" value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} /></Field><Field label="Địa điểm"><input className="input" value={f.place} onChange={(x) => setF({ ...f, place: x.target.value })} /></Field><Field label="Kỷ niệm" hint="Lời này xuất hiện trong sách và khi trình chiếu."><textarea className="input" rows={5} value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} /></Field></div></Sheet>;
}
function Suggest({ close }: { close: () => void }) {
  const photos = useLib((s) => s.photos), meta = useLib((s) => s.m.photoMeta), m = useLib((s) => s.m.photos);
  const [skip, setSkip] = useState<Set<string>>(new Set()), [names, setNames] = useState<Record<string, string>>({}), [album, setAlbum] = useState(false);
  const list = useMemo(() => { const gps = new Map<string, { lat: number; lng: number }>(); meta.forEach((x) => { if (typeof x.lat === 'number' && typeof x.lng === 'number') gps.set(x.id, { lat: x.lat, lng: x.lng }); }); return clusterEvents(photos.filter((p) => !p.eventId), { gps }).filter((c) => c.photoIds.length >= 3).reverse(); }, [photos, meta]);
  const key = (e: EventSuggestion) => e.photoIds[0]!, shown = list.filter((e) => !skip.has(key(e))).slice(0, 40);
  const take = async (e: EventSuggestion) => {
    const title = (names[key(e)] ?? e.title).trim() || e.title;
    const ev = await create('events', { title, confirmed: true, startAt: e.startAt, endAt: e.endAt, place: e.place });
    await patchMany('photos', e.photoIds.map((id) => [id, { eventId: ev.id }]));
    if (album) { const a = await create('albums', newAlbum({ title, place: e.place, startDate: ymd(e.startAt), endDate: ymd(e.endAt), templateId: e.place ? 'adventure' : 'little-family' })); await addToAlbum(a.id, e.photoIds); }
    toast(album ? 'Đã tạo sự kiện và album' : 'Đã tạo sự kiện');
  };
  return (
    <Sheet open wide close={close} title="Gợi ý sự kiện"><p className="text-soft">Những ảnh chụp gần nhau về thời gian và địa điểm. Tên bên dưới chỉ mô tả giờ chụp, bạn đặt lại cho đúng kỷ niệm rồi duyệt.</p>
      <label className="flex items-center gap-3 py-4"><input type="checkbox" className="h-5 w-5" checked={album} onChange={(e) => setAlbum(e.target.checked)} />Tạo luôn album cho sự kiện được duyệt</label>
      <ul className="grid gap-6">{shown.map((e) => <li key={key(e)} className="grid gap-3 border-t border-line pt-5"><div className="flex gap-1.5 overflow-hidden">{e.photoIds.slice(0, 7).map((id) => <Img key={id} id={id} v="thumb" className="h-24 w-24 flex-none rounded object-cover" />)}{e.photoIds.length > 7 && <span className="grid h-24 w-20 flex-none place-items-center text-soft">+{e.photoIds.length - 7}</span>}</div><div className="flex flex-wrap items-center gap-3"><input aria-label="Tên sự kiện" className="input !w-72 flex-1" defaultValue={e.title} onChange={(x) => setNames({ ...names, [key(e)]: x.target.value })} /><Btn sm kind="fill" onClick={() => take(e)}>Duyệt</Btn><Btn sm kind="ghost" onClick={() => setSkip(new Set([...skip, key(e)]))}>Bỏ qua</Btn></div><p className="text-sm text-soft">{fmtRange(e.startAt, e.endAt)} · {e.photoIds.length} ảnh{(m.get(e.photoIds[0]!)?.takenGuessed && ' · ngày đoán') || ''}</p></li>)}</ul>
      {!shown.length && <p className="py-10 text-center text-soft">Chưa có nhóm ảnh nào đủ gần nhau để gợi ý.</p>}</Sheet>
  );
}
