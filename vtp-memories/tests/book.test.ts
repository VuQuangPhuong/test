import { describe, expect, it } from 'vitest';
import { buildBook, photoIdsOf, refreshBook, splitJournal } from '@/core/book';
import { ratio } from '@/core/types';
import { bestRows, innerRatio, visible } from '@/themes/kit';
import { TEMPLATES } from '@/themes/templates';
import { STICKERS } from '@/themes/stickers';
import { STYLE_LIST } from '@/themes/styles';
import { linesNeeded } from '@/themes/fonts';
import { resize, snap } from '@/studio/geometry';
import { ph } from './util';

const mix = (n: number) => Array.from({ length: n }, (_, i) => ph('p' + i, `2024-${String(1 + Math.floor(i / 12) % 12).padStart(2, '0')}-${String(1 + (i % 12)).padStart(2, '0')}T08:00:00`, ...([[4000, 3000], [3000, 4000], [2400, 2400], [4000, 2250], [2000, 3000]] as [number, number][])[i % 5]!, { favorite: i % 7 === 0 }));
const input = (id: string, photos = mix(40)) => ({ title: 'Một chuyến đi thật dài của cả nhà mình', place: 'Đà Lạt', names: 'Ba, Mẹ và con', intro: 'Lời mở đầu.', journal: 'Đoạn một.\nĐoạn hai dài hơn một chút.', outro: 'Hết.', templateId: id, photos });

describe('thư viện mẫu', () => {
  it('đủ 30 mẫu, 10 phong cách, tên và id không trùng', () => { expect(TEMPLATES).toHaveLength(30); expect(STYLE_LIST).toHaveLength(10); expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(30); });
  it('30 bìa khác nhau về bố cục, không chỉ đổi màu', () => { const shape = (id: string) => buildBook(input(id))[0]!.els.map((e) => `${e.type}:${Math.round(e.x / 40)},${Math.round(e.y / 40)},${Math.round(e.w / 40)}`).join('|'); expect(new Set(TEMPLATES.map((t) => shape(t.id))).size).toBe(30); });
  it('mọi họa tiết được gọi đều có hình', () => { for (const t of TEMPLATES) for (const p of buildBook(input(t.id))) for (const e of p.els) if (e.type === 'sticker') expect(STICKERS[e.name], e.name).toBeTruthy(); });
});
describe.each(TEMPLATES.map((t) => t.id))('dàn trang %s', (id) => {
  const i = input(id), book = buildBook(i);
  it('có bìa, mở đầu, nhật ký, kết, bìa sau; số trang chẵn', () => { const k = book.map((b) => b.kind); expect(k[0]).toBe('cover'); expect(k[1]).toBe('opening'); expect(k).toContain('journal'); expect(k.at(-2)).toBe('ending'); expect(k.at(-1)).toBe('back'); expect(book.length % 2).toBe(0); });
  it('không bỏ sót ảnh nào', () => { const used = new Set(book.slice(1).flatMap(photoIdsOf)); for (const p of i.photos) expect(used.has(p.id), p.id).toBe(true); });
  it('ảnh tràn đôi luôn nằm đúng cặp trang đối diện', () => book.forEach((b, n) => { if (b.kind === 'spreadL') { expect(n % 2).toBe(1); expect(book[n + 1]!.kind).toBe('spreadR'); } }));
  it('không cắt ảnh quá mức ở trang nội dung, không tràn khỏi trang', () => { for (const b of book) if (['photos', 'full'].includes(b.kind)) for (const e of b.els) if (e.type === 'photo') { const p = i.photos.find((x) => x.id === e.photoId)!; expect(visible(ratio(p), innerRatio(e.frame, e.w, e.h))).toBeGreaterThan(id === 'love-story' || b.kind === 'full' ? 0.7 : 0.79); expect(e.x).toBeGreaterThanOrEqual(-1); expect(e.x + e.w).toBeLessThanOrEqual(801); expect(e.y + e.h).toBeLessThanOrEqual(1001); } });
  it('chữ tiêu đề và chú thích nằm gọn trong trang', () => { for (const b of book) for (const e of b.els) if (e.type === 'text' && e.text) expect(e.y + linesNeeded(e.text, e.font, e.size, e.w, e.ls, e.upper) * e.size * (e.lh ?? 1.45), `${b.kind}: ${e.text}`).toBeLessThan(1040); });
});
describe('thêm ảnh vào sách đã chỉnh tay', () => {
  it('trang đã khóa và đã chỉnh giữ nguyên từng chi tiết, ảnh cũ chèn đúng thời gian', () => {
    const all = mix(48), first = all.filter((_, i) => i !== 5 && i !== 30), book = buildBook(input('little-family', first));
    const n = book.findIndex((b, i) => i > 6 && b.kind === 'photos'); book[n] = { ...book[n]!, edited: true, els: book[n]!.els.map((e) => ({ ...e, x: e.x + 3 })) }; const cover = (book[0] = { ...book[0]!, locked: true, bg: '#123456' });
    const next = refreshBook(book, input('little-family', all));
    expect(next[0]).toEqual(cover); const at = next.findIndex((b) => b.id === book[n]!.id); expect(next[at]).toEqual(book[n]);
    const used = next.slice(1).flatMap(photoIdsOf); for (const p of all) expect(used.filter((x) => x === p.id).length, p.id).toBe(1);
    const t = next.map((b) => b.t0).filter(Boolean) as string[]; expect(t).toEqual([...t].sort()); expect(next.length % 2).toBe(0);
  });
});
it('chia nhật ký không mất chữ', () => { const t = 'Câu một. Câu hai dài hơn! Câu ba? '.repeat(40); expect(splitJournal(t, 200).join(' ').replace(/\s+/g, '')).toBe(t.replace(/\s+/g, '')); expect(splitJournal(t, 200).every((x) => x.length <= 230)).toBe(true); });
describe('cải tiến theo nghiên cứu', () => {
  it('ảnh yêu thích là ảnh lớn nhất trên trang nhiều ảnh', () => { const r = [1.33, 1.33, 0.75, 1], area = (h: number) => bestRows({ x: 0, y: 0, w: 700, h: 760 }, r, 14, h).map((b) => b.w * b.h); for (let h = 0; h < 4; h++) expect(area(h)[h]! / Math.max(...area(h)), `ảnh ${h}`).toBeGreaterThan(0.6); expect(area(0)[0]).toBe(Math.max(...area(0))); });
  it('album du lịch có trang tóm tắt từng ngày, không bịa nội dung', () => { const ps = [1, 1, 2, 3].map((d, i) => ph('t' + i, `2025-02-2${d}T0${7 + i}:00:00`, 1600, 1200, { place: 'Đà Lạt' })); const t = buildBook(input('adventure', ps)).find((b) => b.kind === 'year')!; const txt = t.els.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('|'); expect(txt).toContain('3 ngày'); expect(txt).toContain('21 tháng 2, 2025'); expect(txt).toContain('2 bức ảnh'); expect(buildBook(input('little-family', ps)).some((b) => b.kind === 'year')).toBe(false); });
});
describe('hình học Studio', () => {
  it('giãn khung đã xoay thì góc đối diện đứng yên', () => { const e = { x: 100, y: 100, w: 200, h: 100, rot: 30 }, c = (b: typeof e) => { const a = (b.rot * Math.PI) / 180, cx = b.x + b.w / 2, cy = b.y + b.h / 2; return [cx + (-b.w / 2) * Math.cos(a) + (b.h / 2) * Math.sin(a), cy + (-b.w / 2) * Math.sin(a) - (b.h / 2) * Math.cos(a)]; }; const r = { ...resize(e, 'se', 40, 25, false), rot: 30 }; c(r).forEach((v, i) => expect(v).toBeCloseTo(c(e)[i]!, 6)); });
  it('hít vào giữa trang', () => expect(snap({ x: 297, y: 10, w: 200, h: 50 }, [], 6)).toMatchObject({ x: 300, gx: [400] }));
});
