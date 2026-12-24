import type { BookPage, Photo } from './types';
import { PAGE_H, PAGE_W, ratio } from './types';
import { ageLabel, growthChapters } from './age';
import { fmtDate, fmtRange, ymd } from './dates';
import { pickBest, suggestCover } from './events';
import { lookOf } from '@/themes/templates';
import { type BookCtx, page } from '@/themes/styles';
import { isEl, LINE, P, R, S, T, TF, THREAD, visible } from '@/themes/kit';

export interface StoryEvent { id: string; title: string; confirmed: boolean; place?: string; note?: string; startAt: string }
export interface BookInput {
  title: string; place?: string; names?: string; startDate?: string; endDate?: string;
  intro?: string; journal?: string; outro?: string; coverPhotoId?: string | null;
  templateId: string;
  /** Đúng thứ tự muốn kể. */
  photos: Photo[];
  events?: StoryEvent[];
  child?: { name: string; birthDate: string } | null;
  letters?: { title: string; body: string; from: string; photo?: Photo }[];
}

export function makeCtx(i: BookInput): BookCtx {
  const L = lookOf(i.templateId);
  const ph = i.photos.filter((p) => p.kind === 'image');
  const dated = ph.map((p) => p.takenAt).filter(Boolean).sort();
  const dates = fmtRange(i.startDate || dated[0], i.endDate || dated[dated.length - 1]);
  const cover = ph.find((p) => p.id === i.coverPhotoId) ?? suggestCover(ph);
  const best = pickBest(ph, 12);
  return {
    pal: L.pal, fonts: L.fonts, motifs: L.motifs, title: i.title, place: i.place ?? '', dates, names: i.names ?? '',
    sub: [i.place, dates].filter(Boolean).join('  ·  '), intro: i.intro ?? '', outro: i.outro ?? '', count: ph.length,
    photos: ph, best: cover ? [cover, ...best.filter((p) => p.id !== cover.id)] : best,
  };
}

/** Chọn ảnh hợp khung nhất; ảnh bìa do gia đình chọn luôn được ưu tiên. */
const picker = (c: BookCtx, fixed: boolean) => {
  const used = new Set<string>();
  return (r: number): Photo | undefined => {
    const free = c.best.filter((p) => !used.has(p.id));
    const pool = free.length ? free : c.best;
    const first = pool[0];
    const p = fixed && !used.size && first ? first : pool.reduce<Photo | undefined>((m, q) => (!m || visible(ratio(q), r) + (q.favorite ? 0.15 : 0) > visible(ratio(m), r) + (m.favorite ? 0.15 : 0) ? q : m), undefined);
    if (p) used.add(p.id);
    return p;
  };
};

export function coverPage(i: BookInput, c = makeCtx(i)): BookPage {
  const { tp } = lookOf(i.templateId);
  return page('cover', tp.coverBg, tp.coverTex ?? 'none', tp.cover(c, picker(c, !!i.coverPhotoId)));
}

/** Chia nhật ký theo đoạn văn, không ngắt giữa câu. */
export function splitJournal(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const para of text.split(/\n+/)) {
    if (cur && (cur + '\n' + para).length > max) push();
    if (para.length <= max) { cur += (cur ? '\n' : '') + para; continue; }
    for (const s of para.match(/[^.!?…]+[.!?…]*["”]?\s*/g) ?? [para]) { if ((cur + s).length > max) push(); cur += s; }
  }
  push();
  return out;
}

interface Section { title: string; sub: string; note?: string; photos: Photo[]; chapter: boolean }

function sections(i: BookInput, photos: Photo[]): Section[] {
  if (i.child?.birthDate) {
    const ch = growthChapters(i.child.birthDate, photos.map((p) => ymd(p.takenAt)).filter(Boolean).sort().pop() ?? i.child.birthDate);
    const secs: Section[] = ch.map((c) => ({ title: c.title, sub: fmtRange(c.from, c.to), photos: photos.filter((p) => p.takenAt && ymd(p.takenAt) >= c.from && ymd(p.takenAt) <= c.to), chapter: true }));
    const seen = new Set(secs.flatMap((s) => s.photos.map((p) => p.id)));
    const rest = photos.filter((p) => !seen.has(p.id));
    const r = secs.filter((s) => s.photos.length);
    if (rest.length) r.push({ title: 'Những khoảnh khắc khác', sub: '', photos: rest, chapter: r.length > 0 });
    return r;
  }
  const ev = new Map((i.events ?? []).map((e) => [e.id, e]));
  const out: (Section & { key: string })[] = [];
  for (const p of photos) {
    const e = p.eventId ? ev.get(p.eventId) : undefined;
    const key = e?.id ?? '';
    const last = out[out.length - 1];
    if (last && last.key === key) last.photos.push(p);
    else out.push({ key, title: e?.confirmed ? e.title : '', sub: e ? [e.place, fmtDate(e.startAt)].filter(Boolean).join('  ·  ') : '', note: e?.note, photos: [p], chapter: !!e?.confirmed && !!e.title });
  }
  if (out.filter((s) => s.chapter).length < 2) out.forEach((s) => { s.chapter = false; });
  return out;
}

const spreadOk = (p: Photo) => p.kind === 'image' && ratio(p) >= 1.25 && ratio(p) <= 2.1 && p.w >= 1400;
const fullOk = (p: Photo) => p.w * p.h >= 1.1e6;

/** Dàn các ảnh thành trang; `at` là số trang đã có (để ảnh tràn đôi luôn bắt đầu ở trang trái). */
export function layoutPhotos(i: BookInput, c: BookCtx, photos: Photo[], at: number, seed = 0): BookPage[] {
  const L = lookOf(i.templateId), out: BookPage[] = [];
  let k = 0, step = seed, since = 0;
  const ph = photos.filter((p) => p.kind === 'image');
  const stamp = (b: BookPage, ps: Photo[]) => { const d = ps.map((p) => p.takenAt).filter(Boolean).sort(); b.t0 = d[0] ?? ''; b.t1 = d[d.length - 1] ?? ''; return b; };
  while (k < ph.length) {
    const p = ph[k]!;
    const left = (at + out.length) % 2 === 1; // trang 0 là bìa; trang lẻ nằm bên trái
    if (L.st.spreadEvery && since >= L.st.spreadEvery && left && spreadOk(p)) {
      const mk = (side: 'left' | 'right') => stamp(page(side === 'left' ? 'spreadL' : 'spreadR', c.pal.deep, 'none', [{ ...P(p, 0, 0, PAGE_W, PAGE_H, 'none', { force: true }), spread: side }]), [p]);
      out.push(mk('left'), mk('right'));
      k++; since = 0; step++;
      continue;
    }
    let n = L.rhythm[step % L.rhythm.length]!;
    const remain = ph.length - k;
    if (n > remain) n = remain;
    if (remain - n === 1 && n < 4 && n > 1) n++; // tránh để lẻ một ảnh ở cuối
    const grp = ph.slice(k, k + n);
    if (n === 1 && fullOk(p) && (p.favorite || step % 3 === 0)) out.push(stamp(L.st.full(c, p, step), grp));
    else out.push(stamp(L.st.photos(c, grp, step), grp));
    k += n; since += n; step++;
  }
  return out;
}

export function yearPage(c: BookCtx): BookPage {
  const months = Array.from({ length: 12 }, (_, m) => c.photos.filter((p) => p.takenAt && Number(p.takenAt.slice(5, 7)) === m + 1));
  const year = c.photos.map((p) => p.takenAt.slice(0, 4)).filter(Boolean).sort().pop() ?? '';
  const days = new Set(c.photos.map((p) => ymd(p.takenAt)).filter(Boolean)).size;
  const places = [...new Set(c.photos.map((p) => p.place).filter(Boolean))];
  return page('year', c.pal.bg, 'none', [
    T('Nhìn lại một năm', 60, 56, 460, 50, { font: c.fonts.b, size: 24, color: c.pal.soft }), TF(year, 60, 92, 460, 120, 100, { font: c.fonts.d, color: c.pal.ink }),
    T([`${c.count} bức ảnh`, `${days} ngày có ảnh`, places.length ? `${places.length} nơi đã đến` : ''].filter(Boolean).join('\n'), 500, 84, 240, 130, { font: c.fonts.b, size: 22, color: c.pal.ink, align: 'right', lh: 1.6 }),
    LINE(60, 232, 680, c.pal.accent, 2),
    ...months.flatMap((ps, m) => { const x = 60 + (m % 3) * 232, y = 262 + Math.floor(m / 3) * 176; const b = ps.find((p) => p.favorite) ?? ps[Math.floor(ps.length / 2)]; return [b ? P(b, x, y, 216, 128, 'none', { force: true }) : R(x, y, 216, 128, c.pal.bg2), T(`Tháng ${m + 1}${ps.length ? `  ·  ${ps.length} ảnh` : ''}`, x, y + 132, 216, 30, { font: c.fonts.b, size: 17, color: c.pal.soft })]; }),
  ]);
}

/** Tóm tắt chuyến đi: mỗi ngày một ảnh, nối nhau bằng đường chỉ. Chỉ dùng thông tin có thật. */
export function tripPage(c: BookCtx, events: StoryEvent[] = []): BookPage | null {
  const by = new Map<string, Photo[]>();
  for (const p of c.photos) if (p.takenAt && !p.takenGuessed) by.set(ymd(p.takenAt), [...(by.get(ymd(p.takenAt)) ?? []), p]);
  const days = [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (days.length < 2 || days.length > 31) return null;
  const show = days.length <= 5 ? days : Array.from({ length: 5 }, (_, i) => days[Math.round((i * (days.length - 1)) / 4)]!), h = 750 / show.length, s = Math.min(150, h - 24), seen = new Set<string>();
  const say = (d: string, ps: Photo[]) => { const cap = ps.find((p) => p.caption)?.caption; if (cap) return cap; const e = events.find((x) => x.confirmed && !seen.has(x.id) && ymd(x.startAt) === d && ps.some((p) => p.eventId === x.id)); if (e) { seen.add(e.id); return e.title; } return `${ps.length} bức ảnh`; };
  const places = new Set(c.photos.map((p) => p.place).filter(Boolean)).size;
  return page('year', c.pal.bg, 'none', [
    TF('Từng ngày một', 60, 50, 420, 90, 56, { font: c.fonts.d, color: c.pal.ink }), T([`${days.length} ngày`, places > 1 ? `${places} nơi` : c.place, `${c.count} ảnh`].filter(Boolean).join('\n'), 520, 56, 220, 110, { font: c.fonts.b, size: 22, color: c.pal.soft, align: 'right', lh: 1.45 }),
    ...show.flatMap(([d, ps], i) => { const y = 200 + i * h, b = ps.find((p) => p.favorite) ?? ps[Math.floor(ps.length / 2)]!; return [i < show.length - 1 && THREAD(60 + s / 2 - h / 2, y + s / 2 + h / 2, h, c.pal.accent, 90), P(b, 60, y, s, s, 'circle', { force: true }), T(fmtDate(d, 'long'), 90 + s, y + s / 2 - 46, 580 - s, 40, { font: c.fonts.d, size: 28, color: c.pal.ink, lh: 1.2 }), T(say(d, ps), 90 + s, y + s / 2 - 2, 580 - s, 62, { font: c.fonts.b, size: 22, color: c.pal.soft, lh: 1.4 })].filter(isEl); }),
  ]);
}

/** Trang lặng: một họa tiết nhỏ giữa khoảng trắng, dùng để giữ đúng cặp trang. */
const quiet = (c: BookCtx) => page('blank', c.pal.bg2, 'none', [S(c.motifs[0]!, 355, 440, 90, c.pal.accent, c.pal.bg, 0, 0.75)]);
/** Trang lặng cân nhịp để bìa sau luôn nằm riêng (số trang chẵn). */
function balance(pages: BookPage[], c: BookCtx) {
  if ((pages.length + 1) % 2 === 1) pages.splice(pages.length - 1, 0, quiet(c));
}
function finish(pages: BookPage[], c: BookCtx, i: BookInput) {
  const { tp } = lookOf(i.templateId);
  balance(pages, c);
  pages.push(page('back', tp.coverBg, tp.coverTex ?? 'none', [T('VTP Memories', 250, 890, 300, 40, { font: 'cormorant', size: 22, color: c.pal.accent, align: 'center', ls: 2 })]));
  return pages;
}

export function buildBook(i: BookInput): BookPage[] {
  const L = lookOf(i.templateId), c = makeCtx(i), st = L.st;
  const pages: BookPage[] = [coverPage(i, c), st.opening(c)];
  const secs = sections(i, c.photos);
  const jr = i.journal ? splitJournal(i.journal, 430) : [];
  const spare = c.best.slice(1);
  let seed = 0;
  secs.forEach((s, k) => {
    if (s.chapter) pages.push(st.chapter(c, s.title, s.sub, pickBest(s.photos, 1)[0]));
    if (s.note) splitJournal(s.note, 520).forEach((x) => pages.push(st.journal(c, x, s.title || 'Nhật ký', undefined)));
    const body = layoutPhotos(i, c, s.photos, pages.length, seed);
    // Xen lời kể vào giữa ảnh, không dồn hết về cuối.
    if (jr.length) {
      const share = k === secs.length - 1 ? jr.length : Math.ceil(jr.length / (secs.length - k));
      const every = Math.max(1, Math.floor(body.length / (share + 1)));
      for (let q = 0; q < share && jr.length; q++) {
        let pos = Math.min(body.length, every * (q + 1) + q);
        while (pos < body.length && body[pos]!.kind === 'spreadR') pos++;
        const ins = [st.journal(c, jr.shift()!, q === 0 && k === 0 ? 'Chuyện kể' : '', spare[(q + k) % Math.max(1, spare.length)])];
        // Giữ ảnh tràn đôi nằm đúng cặp trang.
        if (body.slice(pos).some((b) => b.kind === 'spreadL')) ins.push(st.photos(c, [spare[(q + k + 1) % Math.max(1, spare.length)] ?? c.photos[0]!], q));
        body.splice(pos, 0, ...ins);
      }
    }
    pages.push(...body);
    seed += body.length;
  });
  for (const l of i.letters ?? []) splitJournal(l.body, l.photo ? 380 : 620).forEach((x, n) => { const b = st.journal(c, x, n ? '' : l.title, n ? undefined : l.photo); b.kind = 'letter'; pages.push(b); });
  const ds = c.photos.map((p) => ymd(p.takenAt)).filter(Boolean).sort();
  if (ds.length && (Date.parse(ds[ds.length - 1]!) - Date.parse(ds[0]!)) / 864e5 > 240 && ds[0]!.slice(0, 4) === ds[ds.length - 1]!.slice(0, 4)) pages.push(yearPage(c));
  else if (lookOf(i.templateId).tp.group === 'Du lịch') { const t = tripPage(c, i.events); if (t) pages.push(t); }
  pages.push(st.ending(c));
  return finish(pages, c, i);
}

export const photoIdsOf = (b: BookPage) => b.els.flatMap((e) => (e.type === 'photo' && e.photoId ? [e.photoId] : []));

/**
 * Cập nhật sách khi có ảnh mới hoặc ảnh cũ bổ sung.
 * Trang đã khóa / đã chỉnh tay giữ nguyên từng chi tiết; ảnh mới được chèn
 * vào đúng khoảng thời gian giữa các trang đó.
 */
export function refreshBook(old: BookPage[], i: BookInput): BookPage[] {
  const keep = old.map((b, idx) => ({ b, idx })).filter(({ b }) => b.locked || b.edited);
  if (!keep.length) return buildBook(i);
  const kept = new Set(keep.filter(({ b }) => b.kind !== 'cover').flatMap(({ b }) => photoIdsOf(b)));
  const c = makeCtx(i), L = lookOf(i.templateId);
  const fixed = (k: BookPage['kind']) => keep.find(({ b }) => b.kind === k)?.b;
  const mid = keep.filter(({ b }) => !['cover', 'opening', 'ending', 'back'].includes(b.kind)).map(({ b }) => b);
  const free = c.photos.filter((p) => !kept.has(p.id));
  const buckets: Photo[][] = Array.from({ length: mid.length + 1 }, () => []);
  for (const p of free) {
    let at = 0;
    mid.forEach((b, k) => { if (p.takenAt && b.t0 && b.t0 <= p.takenAt) at = k + 1; });
    if (!p.takenAt) at = mid.length;
    // Không tách đôi một cặp trang tràn đã khóa.
    if (mid[at - 1]?.kind === 'spreadL' && mid[at]?.kind === 'spreadR') at++;
    buckets[at]!.push(p);
  }
  const pages: BookPage[] = [fixed('cover') ?? coverPage(i, c), fixed('opening') ?? L.st.opening(c)];
  buckets.forEach((ps, k) => {
    pages.push(...layoutPhotos(i, c, ps, pages.length, k));
    const m = mid[k];
    if (m) {
      if (m.kind === 'spreadL' && pages.length % 2 === 0) pages.push(quiet(c));
      pages.push(m);
    }
  });
  const hasJournal = mid.some((b) => b.kind === 'journal');
  if (i.journal && !hasJournal) splitJournal(i.journal, 430).forEach((x, n) => pages.push(L.st.journal(c, x, n ? '' : 'Chuyện kể', undefined)));
  pages.push(fixed('ending') ?? L.st.ending(c));
  return finish(pages, c, i);
}

export const childCaption = (birth: string, name: string, p: Photo) => (p.takenAt && birth ? ageLabel(birth, p.takenAt, name) : '');
