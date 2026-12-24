import { useEffect, useMemo, useState } from 'react';
import type { Album } from '@/core/types';
import { factsText, KINDS, type Facts, type Tone, TONES, writeFromTemplate } from '@/core/writer';
import { ageOf, albumDates, albumPhotosNow, childOf, useLib } from '@/data/lib';
import { create, patch } from '@/data/repo';
import { fn, useCloud } from '@/data/cloud';
import { mediaBlob } from '@/data/files';
import { pickBest } from '@/core/events';
import { usePrefs } from '@/ui/prefs';
import { Btn, Field, Sheet, toast, Toggle } from '@/ui/kit';
import { Img } from '@/ui/media';

const TARGET: [string, string][] = [['intro', 'Lời mở đầu'], ['journal', 'Nhật ký (viết tiếp vào cuối)'], ['outro', 'Lời kết'], ['title', 'Tên album'], ['description', 'Mô tả']];
const DEF: Record<string, string> = { title: 'title', intro: 'intro', outro: 'outro' };
/** Mọi nội dung sinh ra đều là bản nháp cho tới khi gia đình duyệt. */
export function WriterSheet({ album, close, onText }: { album?: Album; close: () => void; onText?: (t: string) => void }) {
  const ai = usePrefs((s) => s.ai), member = useCloud((s) => s.member), drafts = useLib((s) => s.m.drafts), child = childOf(album) ?? useLib.getState().children[0];
  const photos = useMemo(() => (album ? albumPhotosNow(album.id) : []), [album]);
  const evs = useMemo(() => { const ids = new Set(photos.map((p) => p.eventId)); return useLib.getState().events.filter((e) => ids.has(e.id) && e.confirmed); }, [photos]);
  const [kind, setKind] = useState(onText ? 'letter' : 'intro'), [tone, setTone] = useState<Tone>('Ấm áp'), [n, setN] = useState(0), [busy, setBusy] = useState(false), [ready, setReady] = useState<boolean | null>(null), [withPics, setPics] = useState(false);
  const [f, setF] = useState<Facts>({ title: album?.title, dates: album ? albumDates(album) : '', place: album?.place, who: album?.participants, event: evs.map((e) => e.title).join('; '), count: photos.length || undefined, age: photos[0] ? ageOf(photos[0], child) : '', child: child?.name });
  const [text, setText] = useState(''), [src, setSrc] = useState<'ai' | 'template'>('template'), [draftId, setDraft] = useState<string | null>(null), [field, setField] = useState('intro');
  const sample = pickBest(photos.filter((p) => p.kind === 'image'), 4);
  useEffect(() => { if (ai && member) void fn<{ ready: boolean }>('ai-write', { action: 'status' }).then((r) => setReady(r.ready)).catch(() => setReady(false)); }, [ai, member]);
  const F = (k: keyof Facts, l: string, ph = '') => <Field label={l}><input className="input" placeholder={ph} value={(f[k] as string) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  const keep = async (t: string, source: 'ai' | 'template') => { setText(t); setSrc(source); setField(DEF[kind] ?? 'journal'); const d = await create('drafts', { targetKind: album ? 'album' : 'letter', targetId: album?.id ?? null, field: DEF[kind] ?? 'journal', text: t, tone, source, status: 'draft' }); setDraft(d.id); };
  const run = async () => {
    setBusy(true);
    try {
      let images: string[] = [];
      if (withPics) images = (await Promise.all(sample.map(async (p) => { const b = await mediaBlob(p.id, 'preview', p.variants); if (!b) return ''; const im = await createImageBitmap(b), c = new OffscreenCanvas(Math.round(im.width * Math.min(1, 900 / Math.max(im.width, im.height))), Math.round(im.height * Math.min(1, 900 / Math.max(im.width, im.height)))); c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); }))).filter(Boolean);
      const r = await fn<{ text: string }>('ai-write', { kind, tone, facts: factsText(f), note: f.note ?? '', consentImages: withPics, images });
      await keep(r.text, 'ai');
    } catch (e) { toast(e instanceof Error ? e.message : 'Chưa viết được, thử lại sau.', { bad: true }); } finally { setBusy(false); setPics(false); }
  };
  const approve = async () => {
    if (onText) onText(text);
    else if (album) { const cur = (album[field as 'intro'] ?? '') as string; await patch('albums', album.id, { [field]: field === 'journal' && cur ? `${cur}\n${text}` : text.trim() }); toast('Đã đưa vào album'); }
    if (draftId) await patch('drafts', draftId, { status: 'approved', text });
    close();
  };
  const old = [...drafts.values()].filter((d) => !d.deletedAt && d.status === 'draft' && d.targetId === album?.id && d.id !== draftId).slice(-5).reverse();
  return (
    <Sheet open wide close={close} title="Viết nhật ký" foot={text ? <><Btn onClick={async () => { if (draftId) await patch('drafts', draftId, { text }); close(); toast('Đã cất bản nháp'); }}>Cất bản nháp</Btn><Btn kind="fill" onClick={approve}>{onText ? 'Dùng nội dung này' : 'Duyệt và đưa vào album'}</Btn></> : undefined}>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="grid content-start gap-4">
          <div className="grid grid-cols-2 gap-3"><Field label="Viết gì"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field><Field label="Giọng văn"><select className="input" value={tone} onChange={(e) => setTone(e.target.value as Tone)}>{TONES.map((t) => <option key={t}>{t}</option>)}</select></Field></div>
          <p className="text-soft">Chỉ những điều ghi dưới đây được dùng để viết. Ô nào trống thì bỏ qua, không thêm thắt.</p>
          <div className="grid grid-cols-2 gap-3">{F('dates', 'Ngày')}{F('place', 'Địa điểm')}</div>{F('who', 'Thành viên')}{F('event', 'Sự kiện', 'Ví dụ: Chuyến du lịch đầu tiên của con')}
          {f.event && <Toggle label="Đúng là lần đầu tiên" hint="Chỉ bật khi gia đình chắc chắn. Nếu tắt, bài viết sẽ không khẳng định “lần đầu”." on={!!f.confirmedFirst} set={(v) => setF({ ...f, confirmedFirst: v })} />}
          <Field label="Kỷ niệm muốn nhắc"><textarea className="input" rows={4} placeholder="Ví dụ: Con ngủ gần hết chuyến đi, Ba Mẹ thay nhau bế con và tranh thủ chụp hình." value={f.note ?? ''} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          {ai && member && ready && sample.length > 0 && <div className="card p-4"><Toggle label="Gửi kèm ảnh cho AI, chỉ lần này" hint={`Gửi ${sample.length} ảnh thu nhỏ, không kèm GPS, tới dịch vụ AI bên ngoài. Tự tắt sau khi viết xong.`} on={withPics} set={setPics} />{withPics && <div className="flex gap-2 pt-2">{sample.map((p) => <Img key={p.id} id={p.id} v="thumb" className="h-14 w-14 rounded object-cover" />)}</div>}</div>}
          <div className="flex flex-wrap gap-2"><Btn onClick={() => { void keep(writeFromTemplate(kind, tone, f, n), 'template'); setN(n + 1); }}>{text && src === 'template' ? 'Mẫu khác' : 'Viết theo mẫu có sẵn'}</Btn>{ai && <Btn kind="fill" icon="wand" disabled={busy || !ready} onClick={run}>{busy ? 'AI đang viết…' : 'Nhờ AI viết'}</Btn>}</div>
          {ai && ready === false && <p className="text-sm text-soft">AI chưa sẵn sàng: cần đặt ANTHROPIC_API_KEY và AI_MODEL trong Supabase Secrets. Mẫu có sẵn vẫn dùng bình thường.</p>}{ai && !member && <p className="text-sm text-soft">Đăng nhập để dùng AI.</p>}
        </div>
        <div className="grid content-start gap-4">
          <Field label={text ? `Bản nháp ${src === 'ai' ? 'do AI viết' : 'theo mẫu'}, hãy sửa cho đúng ý bạn` : 'Bản nháp'}><textarea className="input" style={{ fontFamily: 'Lora, serif', fontSize: '1.08rem', lineHeight: 1.8 }} rows={14} value={text} onChange={(e) => setText(e.target.value)} placeholder="Nội dung sẽ hiện ở đây để bạn xem và sửa trước khi dùng." /></Field>
          {text && album && !onText && <Field label="Đưa vào mục"><select className="input" value={field} onChange={(e) => setField(e.target.value)}>{TARGET.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>}
          {old.length > 0 && <div className="field"><span>Bản nháp trước đó</span>{old.map((d) => <button key={d.id} className="truncate text-left underline underline-offset-4" onClick={() => { setText(d.text); setDraft(d.id); setSrc(d.source); setField(d.field); }}>{d.text.slice(0, 70)}</button>)}</div>}
        </div>
      </div>
    </Sheet>
  );
}
