import type { ReactNode } from 'react';
import type { Photo } from '@/core/types';
import { ratio } from '@/core/types';
import { fmtDate, ymd } from '@/core/dates';
import { Img } from './media';

export interface StoryData { title: string; intro?: string; journal?: string; outro?: string; place?: string; dates?: string; names?: string }
/** Đọc dọc như một câu chuyện: mỗi ngày một nhịp, lời kể xen giữa ảnh. */
export function Story({ d, photos, open, age, events }: { d: StoryData; photos: Photo[]; open: (p: Photo) => void; age?: (p: Photo) => string; events?: Map<string, { title: string; note?: string }> }) {
  const days: { key: string; ps: Photo[] }[] = [];
  for (const p of photos) { const k = ymd(p.takenAt); const l = days[days.length - 1]; if (l && l.key === k) l.ps.push(p); else days.push({ key: k, ps: [p] }); }
  const paras = (d.journal ?? '').split(/\n+/).filter(Boolean);
  const step = Math.max(1, Math.ceil(days.length / Math.max(1, paras.length)));
  let used = 0; const seenEv = new Set<string>();
  return (
    <article className="mx-auto max-w-5xl">
      {d.intro && <p className="mx-auto max-w-2xl whitespace-pre-line py-10 text-center font-display text-[clamp(1.35rem,3.4vw,2rem)] leading-[1.5]">{d.intro}</p>}
      {days.map((day, i) => {
        const ev = day.ps.map((p) => p.eventId && events?.get(p.eventId) ? p.eventId : null).find((e) => e && !seenEv.has(e)); if (ev) seenEv.add(ev);
        const e = ev ? events!.get(ev) : null;
        const para = i % step === 0 ? paras[used++] : undefined;
        const last = i === days.length - 1 ? paras.slice(used) : [];
        const a = age?.(day.ps[0]!);
        return (
          <section key={day.key + i} className="relative py-8 md:grid md:grid-cols-[150px_1fr] md:gap-10">
            <header className="relative mb-4 md:mb-0"><div className="md:sticky md:top-24"><div className="font-display text-2xl leading-tight">{day.key ? fmtDate(day.key, 'short') : 'Chưa rõ ngày'}</div>{a && <div className="mt-1 text-sm text-accent">{a}</div>}{day.ps[0]!.place && <div className="text-sm text-soft">{day.ps[0]!.place}</div>}</div></header>
            <div className="grid gap-4">
              {e?.title && <h3 className="text-3xl">{e.title}</h3>}{e?.note && <Para>{e.note}</Para>}
              {chunk(day.ps).map((g) => <div key={g[0]!.id} className="flex gap-3">{g.map((p) => <figure key={p.id} style={{ flex: `${ratio(p)} 1 0` }}><button type="button" className="block w-full" onClick={() => open(p)}><Img id={p.id} v={g.length === 1 ? 'fhd' : 'preview'} alt={p.caption} className="w-full" style={{ aspectRatio: String(ratio(p)), borderRadius: 'var(--r)', maxHeight: g.length === 1 ? '86vh' : undefined, objectFit: 'cover', objectPosition: `${p.focalX * 100}% ${p.focalY * 100}%` }} /></button>{p.caption && <figcaption className="pt-2 text-soft">{p.caption}</figcaption>}</figure>)}</div>)}
              {para && <Para>{para}</Para>}{last.map((x, k) => <Para key={k}>{x}</Para>)}
            </div>
          </section>
        );
      })}
      {d.outro && <div className="grid justify-items-center gap-6 py-14 text-center"><hr className="thread w-40" /><p className="max-w-xl whitespace-pre-line font-display text-2xl italic leading-relaxed">{d.outro}</p></div>}
    </article>
  );
}
const Para = ({ children }: { children: ReactNode }) => <p className="max-w-2xl whitespace-pre-line py-3 text-lg leading-[1.85]" style={{ fontFamily: 'Lora, serif' }}>{children}</p>;
function chunk(ps: Photo[]): Photo[][] {
  const out: Photo[][] = []; let i = 0;
  while (i < ps.length) { const p = ps[i]!; if (ratio(p) >= 1.2 || i === ps.length - 1) { out.push([p]); i++; continue; } const g = [p]; let s = ratio(p); while (i + g.length < ps.length && g.length < 3 && s < 1.7) { const q = ps[i + g.length]!; g.push(q); s += ratio(q); } out.push(g); i += g.length; }
  return out;
}
