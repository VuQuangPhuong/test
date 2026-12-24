import type { BookPage, El, FrameKind, PageKind, Photo, Texture } from '@/core/types';
import { PAGE_H as H, PAGE_W as W, ratio, uid } from '@/core/types';
import { fmtDate } from '@/core/dates';
import { BLEED, bestRows, isEl, LINE, P, R, rowFit, S, T, TAPE, TF, THREAD, visible, type Box } from './kit';

export interface Pal { bg: string; bg2: string; ink: string; soft: string; accent: string; deep: string }
export interface Fonts { d: string; b: string; h: string }
export interface Look { pal: Pal; fonts: Fonts; motifs: string[] }

export interface BookCtx extends Look {
  title: string; sub: string; place: string; dates: string; names: string;
  intro: string; outro: string; count: number;
  photos: Photo[]; best: Photo[];
}
export interface StyleDef extends Look {
  id: string; name: string; desc: string; texture: Texture;
  /** Nhịp số ảnh mỗi trang – tạo tiết tấu nhanh chậm riêng của từng phong cách. */
  rhythm: number[];
  /** Cứ bao nhiêu ảnh thì cho một ảnh tràn hai trang; 0 = không dùng. */
  spreadEvery: number;
  photos(c: BookCtx, ps: Photo[], i: number): BookPage;
  full(c: BookCtx, p: Photo, i: number): BookPage;
  opening(c: BookCtx): BookPage;
  chapter(c: BookCtx, title: string, sub: string, p?: Photo): BookPage;
  journal(c: BookCtx, text: string, head: string, p?: Photo): BookPage;
  ending(c: BookCtx): BookPage;
}

export const page = (kind: PageKind, bg: string, texture: Texture, els: (El | null | undefined | false)[]): BookPage => ({ id: uid(), kind, bg, texture, els: els.filter(isEl) });
export const cap = (p: Photo) => p.caption || [p.takenAt && !p.takenGuessed ? fmtDate(p.takenAt) : p.takenAt ? p.takenAt.slice(0, 4) : '', p.place].filter(Boolean).join('  ·  ');
const uniq = (ps: Photo[]) => [...new Set(ps.map(cap).filter(Boolean))].slice(0, 2).join('\n');
const place = (ps: Photo[], b: Box[], f: FrameKind, rot?: number[]) => ps.map((p, i) => P(p, b[i]!.x, b[i]!.y, b[i]!.w, b[i]!.h, f, { rot: rot?.[i] ?? 0 }));
/** Ảnh yêu thích trong nhóm được làm ảnh chính của trang. */
const boxes = (b: Box, ps: Photo[], gap: number) => bestRows(b, ps.map(ratio), gap, ps.length > 2 ? ps.findIndex((p) => p.favorite) : -1);
const under = (b: Box[]) => Math.max(...b.map((q) => q.y + q.h));
const mot = (c: Look, i: number) => c.motifs[i % c.motifs.length]!;
const canFull = (p: Photo) => visible(ratio(p), W / H) >= 0.72;

/* 1 ─ Luxury: ảnh đặt lệch trục, khoảng thở lớn, một nét vàng mảnh */
const luxe: StyleDef = {
  id: 'luxe', name: 'Luxury Photobook', desc: 'Tối giản, ảnh lớn, nhiều khoảng trắng, một nét vàng mảnh.', texture: 'none',
  pal: { bg: '#FAF7F2', bg2: '#F3EEE6', ink: '#292724', soft: '#8A7F74', accent: '#C6A96B', deep: '#3B332D' },
  fonts: { d: 'cormorant', b: 'viet', h: 'cormorant' }, motifs: ['sprig'], rhythm: [1, 2, 1, 3, 1, 2], spreadEvery: 9,
  photos(c, ps, i) {
    const one = ps.length === 1;
    const b = boxes({ x: 80, y: one ? 110 : 90, w: 640, h: one ? 700 : 740 }, ps, 16);
    const y = under(b);
    return page('photos', c.pal.bg, 'none', [...place(ps, b, 'none'), LINE(b[0]!.x, y + 34, 44, c.pal.accent, 1.5), T(uniq(ps), b[0]!.x, y + 48, 560, 70, { font: c.fonts.b, size: 19, color: c.pal.soft, ls: 0.6 }), i % 4 === 3 && S(mot(c, i), 700, 900, 50, c.pal.accent, undefined, 0, 0.5)]);
  },
  full: (c, p) => canFull(p) ? page('full', c.pal.bg, 'none', [BLEED(p)]) : page('full', c.pal.bg, 'none', [P(p, 0, 170, W, 560, 'none', { ay: 0.4 }), T(cap(p), 80, 860, 640, 40, { size: 19, color: c.pal.soft, align: 'center', ls: 0.6 })]),
  opening: (c) => page('opening', c.pal.bg, 'none', [TF(c.title, 110, 300, 580, 230, 76, { font: c.fonts.d, color: c.pal.ink, align: 'center', valign: 'bottom', weight: 500, lh: 1.08 }), LINE(370, 560, 60, c.pal.accent), T(c.intro || c.sub, 170, 600, 460, 260, { font: c.fonts.b, size: 22, color: c.pal.soft, align: 'center', lh: 1.75 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg2, 'none', [P(p, 270, 150, 260, 330, 'none'), TF(t, 100, 540, 600, 150, 58, { font: c.fonts.d, color: c.pal.ink, align: 'center', weight: 500, italic: true }), LINE(375, 712, 50, c.pal.accent), T(s, 100, 735, 600, 60, { size: 20, color: c.pal.soft, align: 'center', ls: 1 })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'none', [T(h, 130, 130, 540, 50, { font: c.fonts.d, size: 34, italic: true, color: c.pal.accent }), T(x, 130, 210, 540, p ? 400 : 640, { font: 'lora', size: 26, color: c.pal.ink, lh: 1.75 }), p && P(p, 130, 650, 540, 260, 'none', { ax: 0 })]),
  ending: (c) => page('ending', c.pal.bg2, 'none', [S(mot(c, 0), 365, 270, 70, c.pal.accent), T(c.outro || 'Và câu chuyện vẫn còn tiếp.', 150, 390, 500, 260, { font: c.fonts.d, size: 38, italic: true, align: 'center', color: c.pal.ink, lh: 1.4 }), T(c.sub, 150, 860, 500, 40, { size: 18, align: 'center', color: c.pal.soft, ls: 1 })]),
};

/* 2 ─ Family Warm: đường chỉ khâu chạy mép trang, chú thích như lời kể */
const warm: StyleDef = {
  id: 'warm', name: 'Family Warm', desc: 'Màu kem ấm, góc ảnh bo nhẹ, đường chỉ khâu nối các trang.', texture: 'paper',
  pal: { bg: '#F5EDE3', bg2: '#FAF7F2', ink: '#5A4438', soft: '#8E7566', accent: '#D9A7A0', deep: '#5A4438' },
  fonts: { d: 'playfair', b: 'lora', h: 'dancing' }, motifs: ['heartLine', 'house', 'leaf', 'tea'], rhythm: [2, 3, 1, 4, 2, 3], spreadEvery: 14,
  photos(c, ps, i) {
    const b = boxes({ x: 56, y: 60, w: 688, h: 760 }, ps, 14);
    const y = under(b);
    return page('photos', i % 3 === 2 ? c.pal.bg2 : c.pal.bg, 'paper', [...place(ps, b, 'rounded'), THREAD(56, 922, 688, c.pal.accent), T(uniq(ps), 90, Math.min(y + 18, 850), 620, 66, { font: c.fonts.b, italic: true, size: 22, color: c.pal.soft, align: 'center', lh: 1.35 }), i % 2 === 0 && S(mot(c, i), 376, 898, 48, c.pal.accent, c.pal.bg)]);
  },
  full: (c, p) => page('full', c.pal.bg, 'paper', [P(p, 36, 36, 728, canFull(p) ? 850 : 760, 'rounded'), T(cap(p), 60, 905, 680, 60, { font: c.fonts.h, size: 34, color: c.pal.ink, align: 'center' })]),
  opening: (c) => page('opening', c.pal.bg2, 'paper', [S('heartLine', 350, 130, 100, c.pal.accent), TF(c.title, 90, 260, 620, 190, 68, { font: c.fonts.d, color: c.pal.ink, align: 'center', italic: true, lh: 1.15 }), THREAD(200, 478, 400, c.pal.accent), T(c.intro || c.sub, 120, 520, 560, 330, { font: c.fonts.b, size: 27, color: c.pal.ink, align: 'center', lh: 1.7 }), T(c.names, 120, 880, 560, 50, { font: c.fonts.h, size: 36, color: c.pal.accent, align: 'center' })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg, 'paper', [P(p, 90, 80, 620, 480, 'rounded'), THREAD(90, 610, 620, c.pal.accent), TF(t, 90, 640, 620, 160, 60, { font: c.fonts.d, italic: true, color: c.pal.ink, align: 'center' }), T(s, 90, 815, 620, 50, { font: c.fonts.b, size: 24, color: c.pal.soft, align: 'center' })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg2, 'lines', [T(h, 90, 80, 620, 70, { font: c.fonts.h, size: 48, color: c.pal.accent }), T(x, 90, 175, 620, p ? 430 : 720, { font: c.fonts.b, size: 28, color: c.pal.ink, lh: 1.72 }), p && P(p, 90, 640, 620, 290, 'rounded', { ax: 1 })]),
  ending: (c) => page('ending', c.pal.bg, 'paper', [T(c.outro || 'Những điều bình thường nhất rồi sẽ là những điều đáng nhớ.', 110, 330, 580, 280, { font: c.fonts.d, italic: true, size: 40, align: 'center', color: c.pal.ink, lh: 1.4 }), THREAD(130, 660, 540, c.pal.accent), S('heartLine', 366, 628, 68, c.pal.accent), T('Còn tiếp…', 130, 730, 540, 60, { font: c.fonts.h, size: 44, color: c.pal.soft, align: 'center' })]),
};

/* 3 ─ Baby Diary: khung vòm và khung tròn, nền pastel đổi theo trang */
const baby: StyleDef = {
  id: 'baby', name: 'Baby Diary', desc: 'Pastel dịu, khung vòm, hình vẽ nhỏ tinh tế.', texture: 'none',
  pal: { bg: '#FBF3EF', bg2: '#EEF2EA', ink: '#5A4438', soft: '#9A8578', accent: '#E3B7AE', deep: '#A8B5A2' },
  fonts: { d: 'mali', b: 'quick', h: 'patrick' }, motifs: ['feet', 'bunny', 'cloud', 'star', 'bottle', 'bear'], rhythm: [1, 2, 2, 3, 1, 4], spreadEvery: 0,
  photos(c, ps, i) {
    const bg = [c.pal.bg, c.pal.bg2, '#F6EFDD'][i % 3]!;
    const single = ps.length === 1;
    const b = boxes({ x: 80, y: 90, w: 640, h: single ? 690 : 720 }, ps, 26);
    const y = under(b);
    const portrait = single && ratio(ps[0]!) < 1;
    return page('photos', bg, i % 4 === 1 ? 'dots' : 'none', [S(mot(c, i + 1), 636, 24, 92, c.pal.accent, '#fff', 8, 0.75), ...place(ps, b, portrait ? 'arch' : 'rounded'), S(mot(c, i), 60, y - 42, 92, c.pal.deep, '#fff', -10), T(uniq(ps), 160, y + 22, 520, 76, { font: c.fonts.d, size: 24, color: c.pal.ink, align: 'center' })]);
  },
  full: (c, p) => page('full', c.pal.accent, 'none', [P(p, 60, 60, 680, 780, ratio(p) < 1 ? 'arch' : 'rounded'), T(cap(p), 80, 870, 640, 70, { font: c.fonts.d, size: 30, color: '#fff', align: 'center' })]),
  opening: (c) => page('opening', c.pal.bg2, 'none', [S('cloud', 70, 90, 170, '#FFFFFF'), S('cloud', 560, 170, 130, '#FFFFFF'), S('feet', 330, 180, 140, c.pal.accent), TF(c.title, 90, 350, 620, 180, 58, { font: c.fonts.d, weight: 600, color: c.pal.ink, align: 'center', lh: 1.25 }), T(c.intro || c.sub, 130, 560, 540, 300, { font: c.fonts.b, size: 27, weight: 500, color: c.pal.ink, align: 'center', lh: 1.65 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg, 'dots', [P(p, 200, 90, 400, 400, 'circle', { force: true }), S(mot(c, t.length), 540, 400, 120, c.pal.deep, '#fff', 10), TF(t, 90, 560, 620, 170, 54, { font: c.fonts.d, weight: 600, color: c.pal.ink, align: 'center', lh: 1.25 }), T(s, 90, 745, 620, 50, { font: c.fonts.b, size: 25, color: c.pal.soft, align: 'center' })]),
  journal: (c, x, h, p) => page('journal', '#FFFDF9', 'lines', [S(mot(c, h.length), 600, 50, 110, c.pal.accent, '#fff', 8), T(h, 80, 80, 520, 70, { font: c.fonts.d, weight: 600, size: 38, color: c.pal.accent }), T(x, 80, 180, 640, p ? 420 : 700, { font: c.fonts.h, size: 31, color: c.pal.ink, lh: 1.55 }), p && P(p, 240, 640, 320, 290, 'rounded')]),
  ending: (c) => page('ending', c.pal.bg2, 'none', [S('moon', 330, 200, 140, '#F0D9A8'), S('star', 230, 250, 40, '#F0D9A8'), S('star', 540, 200, 28, '#F0D9A8'), T(c.outro || 'Ngủ ngoan nhé, mai mình lại kể tiếp.', 120, 420, 560, 260, { font: c.fonts.d, size: 38, align: 'center', color: c.pal.ink, lh: 1.5 }), S('bunny', 350, 730, 100, '#fff', c.pal.accent)]),
};

/* 4 ─ Cinematic: khung 2.39:1 xếp dọc như phân cảnh, chữ phụ đề */
const cinema: StyleDef = {
  id: 'cinema', name: 'Cinematic Memories', desc: 'Nền tối, ảnh tràn khung, chữ như phụ đề phim.', texture: 'none',
  pal: { bg: '#161412', bg2: '#201C19', ink: '#F5EDE3', soft: '#A89B8C', accent: '#C6A96B', deep: '#0C0B0A' },
  fonts: { d: 'playfair', b: 'viet', h: 'playfair' }, motifs: ['moon'], rhythm: [1, 2, 1, 1, 3, 2], spreadEvery: 5,
  photos(c, ps) {
    const b = boxes({ x: 0, y: 70, w: W, h: 760 }, ps, 8);
    return page('photos', c.pal.bg, 'none', [...place(ps, b, 'none'), T(uniq(ps), 60, 866, 680, 80, { size: 22, color: c.pal.soft, align: 'center', lh: 1.5 })]);
  },
  full: (c, p) => { const ok = canFull(p); return page('full', c.pal.deep, 'none', [BLEED(p, 0, H, 'middle'), ok && R(0, 640, W, 360, 'fade:#000000', { opacity: 0.75 }), T(cap(p), 60, 890, 680, 60, { font: c.fonts.d, italic: true, size: 30, color: '#FFFFFF', align: 'center' })]); },
  opening: (c) => page('opening', c.pal.deep, 'none', [T(c.dates, 80, 330, 640, 40, { size: 20, color: c.pal.accent, align: 'center', ls: 5 }), TF(c.title, 60, 385, 680, 210, 78, { font: c.fonts.d, color: c.pal.ink, align: 'center', lh: 1.12 }), T(c.intro || c.place, 130, 625, 540, 270, { size: 24, color: c.pal.soft, align: 'center', lh: 1.8 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.deep, 'none', [p && BLEED(p, 0, H, 'middle'), R(0, 0, W, H, '#000000', { opacity: 0.45 }), TF(t, 70, 390, 660, 190, 70, { font: c.fonts.d, italic: true, color: '#fff', align: 'center' }), T(s, 70, 590, 660, 50, { size: 21, color: c.pal.accent, align: 'center', ls: 3 })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg2, 'none', [p && P(p, 0, 0, W, 400, 'none', { ay: 0 }), T(h, 90, p ? 440 : 160, 620, 50, { size: 19, color: c.pal.accent, ls: 4 }), T(x, 90, p ? 500 : 230, 620, p ? 430 : 640, { font: c.fonts.d, size: 28, color: c.pal.ink, lh: 1.65 })]),
  ending: (c) => page('ending', c.pal.deep, 'none', [T(c.outro || 'Còn tiếp', 90, 400, 620, 200, { font: c.fonts.d, italic: true, size: 50, color: c.pal.ink, align: 'center', lh: 1.35 }), T([c.names, c.dates].filter(Boolean).join('\n'), 90, 820, 620, 100, { size: 19, color: c.pal.soft, align: 'center', lh: 1.9, ls: 1 })]),
};

/* 5 ─ Vintage Film: dải phim, dấu ngày cam, ảnh lệch nhẹ */
const film: StyleDef = {
  id: 'film', name: 'Vintage Film', desc: 'Dải phim, dấu ngày màu cam, sắc nâu hoài niệm.', texture: 'paper',
  pal: { bg: '#E9DDC7', bg2: '#DCCBAE', ink: '#3A2C22', soft: '#7D6A55', accent: '#C8682F', deep: '#241B15' },
  fonts: { d: 'yeseva', b: 'mono', h: 'dancing' }, motifs: ['camera', 'star'], rhythm: [3, 1, 2, 3, 2, 1], spreadEvery: 0,
  photos(c, ps, i) {
    const strip = ps.length === 3;
    const stamp = (p: Photo, b: Box) => p.takenAt && !p.takenGuessed ? T(`'${p.takenAt.slice(2, 4)} ${p.takenAt.slice(5, 7)} ${p.takenAt.slice(8, 10)}`, b.x + b.w - 190, b.y + b.h - (strip ? 74 : 44), 170, 30, { font: 'mono', size: 21, color: '#FF9A4D', align: 'right' }) : null;
    if (strip) {
      const bs = ps.map((_, k): Box => ({ x: 150, y: 40 + k * 308, w: 500, h: 300 }));
      const els = ps.map((p, k) => P(p, bs[k]!.x, bs[k]!.y, 500, 300, 'none'));
      return page('photos', c.pal.bg, 'paper', [R(110, 0, 580, H, c.pal.deep), ...Array.from({ length: 21 }, (_, k) => [R(120, 12 + k * 48, 20, 28, c.pal.bg, { radius: 4 }), R(660, 12 + k * 48, 20, 28, c.pal.bg, { radius: 4 })]).flat(), ...els, ...ps.map((p, k) => stamp(p, els[k]!)), T(`VTP 400   ${i + 1}A`, 704, 470, 80, 90, { font: 'mono', size: 15, color: c.pal.soft })]);
    }
    const b = boxes({ x: 70, y: 80, w: 660, h: 760 }, ps, 34);
    const els = place(ps, b, 'mat', [-1.4, 1.2]);
    return page('photos', c.pal.bg, 'paper', [...els, ...ps.map((p, k) => stamp(p, { x: els[k]!.x, y: els[k]!.y, w: els[k]!.w - 24, h: els[k]!.h - 24 })), T(uniq(ps), 80, 890, 640, 70, { font: c.fonts.b, size: 19, color: c.pal.soft })]);
  },
  full: (c, p) => page('full', c.pal.deep, 'none', [P(p, 50, 60, 700, 800, 'mat'), T(cap(p), 60, 895, 680, 50, { font: c.fonts.b, size: 20, color: c.pal.bg })]),
  opening: (c) => page('opening', c.pal.bg, 'paper', [R(60, 60, 680, 880, undefined, { stroke: c.pal.ink, sw: 2 }), R(72, 72, 656, 856, undefined, { stroke: c.pal.ink, sw: 1 }), S('camera', 345, 150, 110, c.pal.ink, c.pal.bg), TF(c.title, 120, 300, 560, 190, 60, { font: c.fonts.d, color: c.pal.ink, align: 'center' }), T(c.intro || c.sub, 130, 520, 540, 330, { font: c.fonts.b, size: 21, color: c.pal.ink, align: 'center', lh: 1.8 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.accent, 'paper', [P(p, 130, 110, 540, 440, 'mat', { rot: -2 }), TF(t, 90, 620, 620, 170, 62, { font: c.fonts.d, color: c.pal.bg, align: 'left' }), T(s, 90, 805, 620, 60, { font: c.fonts.b, size: 21, color: c.pal.bg })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'lines', [T(h, 90, 90, 620, 60, { font: c.fonts.h, size: 50, color: c.pal.accent }), T(x, 90, 190, 620, p ? 410 : 700, { font: c.fonts.b, size: 21, color: c.pal.ink, lh: 1.95 }), p && P(p, 330, 640, 380, 290, 'mat', { rot: 2, ax: 1 })]),
  ending: (c) => page('ending', c.pal.deep, 'none', [...Array.from({ length: 13 }, (_, k) => [R(20 + k * 62, 24, 34, 24, c.pal.bg, { radius: 4 }), R(20 + k * 62, 952, 34, 24, c.pal.bg, { radius: 4 })]).flat(), T(c.outro || 'Hết cuộn phim. Cuộn sau, mình lại chụp tiếp.', 110, 380, 580, 240, { font: c.fonts.d, size: 38, color: c.pal.bg, align: 'center', lh: 1.4 })]),
};

/* 6 ─ Travel Journal: ô lưới, băng keo, dấu bưu điện, đường đi nét đứt */
const travel: StyleDef = {
  id: 'travel', name: 'Travel Journal', desc: 'Nhật ký du lịch với địa điểm, ngày tháng, dấu bưu điện.', texture: 'grid',
  pal: { bg: '#F4EFE3', bg2: '#DDE3D6', ink: '#33433A', soft: '#74806F', accent: '#C9784E', deep: '#4F6B5B' },
  fonts: { d: 'oswald', b: 'lora', h: 'patrick' }, motifs: ['pine', 'mountain', 'compass', 'plane', 'camera'], rhythm: [2, 1, 3, 2, 4, 1], spreadEvery: 8,
  photos(c, ps, i) {
    const f0 = ps[0]!;
    const b = boxes({ x: 60, y: 180, w: 680, h: 670 }, ps, 26);
    return page('photos', c.pal.bg, 'grid', [T(f0.takenAt ? f0.takenAt.slice(8, 10) : '', 60, 40, 120, 110, { font: c.fonts.d, weight: 600, size: 92, color: c.pal.accent, lh: 1.1 }), T([f0.takenAt ? fmtDate(f0.takenAt, 'month') : '', f0.place].filter(Boolean).join('\n'), f0.takenAt ? 180 : 60, 62, 440, 90, { font: c.fonts.d, size: 27, color: c.pal.ink, upper: true, ls: 1.5, lh: 1.4 }), S('postmark', 610, 34, 130, c.pal.soft, undefined, -10, 0.55), ...place(ps, b, 'mat', ps.map((_, k) => (k % 2 ? 1.2 : -1))), TAPE(b[0]!.x + b[0]!.w / 2 - 65, b[0]!.y - 16, 130, c.pal.bg2, -3), S(mot(c, i), 660, 872, 92, c.pal.deep, c.pal.bg2), T(ps.map((p) => p.caption).filter(Boolean).join(' '), 60, 885, 580, 80, { font: c.fonts.h, size: 28, color: c.pal.ink })]);
  },
  full: (c, p) => canFull(p) ? page('full', c.pal.deep, 'none', [BLEED(p), T(p.place ?? '', 40, 890, 720, 70, { font: c.fonts.d, size: 40, upper: true, color: '#fff', ls: 3 })]) : page('full', c.pal.deep, 'none', [P(p, 40, 160, 720, 600, 'mat'), T(cap(p), 60, 820, 680, 80, { font: c.fonts.d, size: 32, upper: true, color: '#fff', ls: 2, align: 'center' })]),
  opening: (c) => page('opening', c.pal.bg, 'grid', [S('compass', 80, 80, 150, c.pal.deep, c.pal.accent), TF(c.title, 80, 270, 640, 200, 76, { font: c.fonts.d, weight: 600, upper: true, color: c.pal.ink, lh: 1.18 }), T([c.place, c.dates, c.names].filter(Boolean).join('\n'), 80, 490, 640, 130, { font: c.fonts.h, size: 32, color: c.pal.accent, lh: 1.35 }), T(c.intro, 80, 640, 600, 270, { font: c.fonts.b, size: 25, color: c.pal.ink, lh: 1.7 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.accent, 'paper', [P(p, 60, 60, 680, 520, 'stamp', { rot: -1.5 }), S('postmark', 520, 470, 200, c.pal.ink, undefined, -14, 0.5), TF(t, 70, 640, 660, 160, 70, { font: c.fonts.d, weight: 600, upper: true, color: '#fff', lh: 1.18 }), T(s, 70, 820, 660, 60, { font: c.fonts.h, size: 34, color: '#fff' })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'grid', [R(56, 60, 688, 880, '#FFFDF7', { opacity: 0.9 }), T(h, 96, 96, 610, 60, { font: c.fonts.d, weight: 500, upper: true, size: 34, color: c.pal.accent, ls: 1 }), T(x, 96, 180, 610, p ? 420 : 710, { font: c.fonts.h, size: 31, color: c.pal.ink, lh: 1.55 }), p && P(p, 96, 640, 400, 270, 'mat', { ax: 0, rot: -2 }), S('plane', 590, 780, 90, c.pal.deep)]),
  ending: (c) => page('ending', c.pal.deep, 'none', [S('mountain', 200, 180, 400, c.pal.soft, c.pal.bg), T(c.outro || 'Về đến nhà rồi. Chuyến sau mình đi đâu?', 100, 560, 600, 200, { font: c.fonts.h, size: 46, color: c.pal.bg, align: 'center', lh: 1.35 }), T([c.place, c.dates].filter(Boolean).join('  ·  '), 100, 860, 600, 40, { font: c.fonts.d, size: 22, ls: 2, color: c.pal.bg2, align: 'center', upper: true })]),
};

/* 7 ─ Wedding: đối xứng tuyệt đối, viền kép, khung vòm */
const wedding: StyleDef = {
  id: 'wedding', name: 'Wedding Story', desc: 'Đối xứng, viền kép mảnh, chữ thư pháp thanh.', texture: 'linen',
  pal: { bg: '#F8F4EC', bg2: '#EFE7DA', ink: '#4A3F36', soft: '#9A8B7A', accent: '#B99B6B', deep: '#7D8A76' },
  fonts: { d: 'charm', b: 'cormorant', h: 'charm' }, motifs: ['sprig', 'rings', 'bird'], rhythm: [2, 1, 2, 1, 3, 1], spreadEvery: 7,
  photos(c, ps, i) {
    const b = ps.length === 2 && ps.every((p) => ratio(p) < 1) ? rowFit({ x: 70, y: 120, w: 660, h: 660 }, ps.map(ratio), 24) : boxes({ x: 90, y: 100, w: 620, h: 710 }, ps, 20);
    const y = under(b);
    return page('photos', i % 2 ? c.pal.bg2 : c.pal.bg, 'linen', [R(30, 30, 740, 940, undefined, { stroke: c.pal.accent, sw: 1.2, opacity: 0.7 }), R(40, 40, 720, 920, undefined, { stroke: c.pal.accent, sw: 0.8, opacity: 0.5 }), ...place(ps, b, ps.length === 1 && ratio(ps[0]!) < 1 ? 'arch' : 'none'), T(uniq(ps), 120, Math.max(y + 26, 850), 560, 70, { font: c.fonts.b, italic: true, size: 26, color: c.pal.soft, align: 'center' })]);
  },
  full: (c, p) => canFull(p) ? page('full', c.pal.bg, 'none', [BLEED(p), R(26, 26, 748, 948, undefined, { stroke: '#FFFFFF', sw: 1.4, opacity: 0.8 })]) : page('full', c.pal.bg2, 'linen', [P(p, 40, 120, 720, 700, 'none'), T(cap(p), 100, 860, 600, 50, { font: c.fonts.b, italic: true, size: 26, align: 'center', color: c.pal.soft })]),
  opening: (c) => page('opening', c.pal.bg, 'linen', [R(30, 30, 740, 940, undefined, { stroke: c.pal.accent, sw: 1.2 }), S('sprig', 230, 130, 150, c.pal.deep, undefined, -48), S('sprig', 420, 130, 150, c.pal.deep, undefined, 48), TF(c.title, 100, 320, 600, 190, 74, { font: c.fonts.d, weight: 700, color: c.pal.ink, align: 'center', lh: 1.3 }), T(c.dates, 100, 525, 600, 40, { font: c.fonts.b, size: 26, ls: 4, color: c.pal.accent, align: 'center' }), T(c.intro || c.names, 150, 600, 500, 270, { font: c.fonts.b, size: 29, italic: true, color: c.pal.ink, align: 'center', lh: 1.55 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg2, 'linen', [P(p, 200, 90, 400, 500, 'arch'), TF(t, 90, 640, 620, 150, 62, { font: c.fonts.d, weight: 700, color: c.pal.ink, align: 'center', lh: 1.3 }), T(s, 90, 810, 620, 50, { font: c.fonts.b, size: 26, color: c.pal.accent, align: 'center', ls: 2 })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'linen', [R(30, 30, 740, 940, undefined, { stroke: c.pal.accent, sw: 1.2, opacity: 0.6 }), T(h, 110, 90, 580, 70, { font: c.fonts.d, size: 44, color: c.pal.accent, align: 'center' }), T(x, 120, 190, 560, p ? 420 : 680, { font: c.fonts.b, size: 30, color: c.pal.ink, align: 'center', lh: 1.55 }), p && P(p, 200, 640, 400, 270, 'none')]),
  ending: (c) => page('ending', c.pal.bg, 'linen', [S('rings', 320, 230, 160, c.pal.accent, c.pal.deep), T(c.outro || 'Và từ đó, mình đi cùng nhau.', 120, 440, 560, 200, { font: c.fonts.d, size: 46, color: c.pal.ink, align: 'center', lh: 1.5 }), T(c.names, 120, 720, 560, 50, { font: c.fonts.b, size: 28, ls: 3, color: c.pal.soft, align: 'center' })]),
};

/* 8 ─ Minimal White: phòng triển lãm, nhãn tường cạnh ảnh */
const white: StyleDef = {
  id: 'white', name: 'Minimal White', desc: 'Nền trắng như phòng triển lãm, nhãn nhỏ cạnh ảnh.', texture: 'none',
  pal: { bg: '#FFFFFF', bg2: '#F6F5F3', ink: '#1F1E1C', soft: '#8B8883', accent: '#1F1E1C', deep: '#1F1E1C' },
  fonts: { d: 'lora', b: 'viet', h: 'lora' }, motifs: ['dots'], rhythm: [1, 1, 2, 1, 3, 1], spreadEvery: 10,
  photos(c, ps, i) {
    const right = i % 2 === 1;
    if (ps.length === 1) {
      const e = P(ps[0], right ? 220 : 60, 90, 520, 760, 'none', { ax: right ? 1 : 0, ay: 1 });
      return page('photos', c.pal.bg, 'none', [e, T(cap(ps[0]!), right ? 60 : e.x + e.w + 24, e.y + e.h - 90, right ? Math.max(120, e.x - 84) : Math.max(120, 780 - (e.x + e.w + 24)), 90, { size: 17, color: c.pal.soft, valign: 'bottom', align: right ? 'right' : 'left', lh: 1.55 })]);
    }
    const b = boxes({ x: 60, y: 60, w: 680, h: 780 }, ps, 40);
    return page('photos', c.pal.bg, 'none', [...place(ps, b, 'none'), T(uniq(ps), b[0]!.x, under(b) + 22, 600, 60, { size: 17, color: c.pal.soft, lh: 1.55 })]);
  },
  full: (c, p) => page('full', c.pal.bg, 'none', [P(p, 0, 0, W, canFull(p) ? 910 : 800, 'none', { ay: 1 }), T(cap(p), 40, 932, 720, 40, { size: 17, color: c.pal.soft })]),
  opening: (c) => page('opening', c.pal.bg, 'none', [TF(c.title, 60, 60, 520, 260, 60, { font: c.fonts.d, color: c.pal.ink, lh: 1.2 }), T(c.intro || '', 60, 520, 440, 330, { size: 22, color: c.pal.ink, lh: 1.8 }), T([c.place, c.dates].filter(Boolean).join('\n'), 60, 880, 500, 70, { size: 17, color: c.pal.soft, lh: 1.7 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg2, 'none', [TF(t, 60, 60, 600, 180, 52, { font: c.fonts.d, color: c.pal.ink }), T(s, 60, 250, 600, 40, { size: 18, color: c.pal.soft }), P(p, 400, 560, 340, 380, 'none', { ax: 1, ay: 1 })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'none', [T(h, 60, 60, 300, 40, { size: 18, color: c.pal.soft }), T(x, 260, p ? 470 : 200, 480, p ? 460 : 720, { size: 22, color: c.pal.ink, lh: 1.85 }), p && P(p, 260, 60, 480, 370, 'none', { ax: 0, ay: 0 })]),
  ending: (c) => page('ending', c.pal.bg, 'none', [T(c.outro || 'Cảm ơn những ngày đã qua.', 60, 720, 560, 200, { font: c.fonts.d, size: 34, color: c.pal.ink, lh: 1.45, valign: 'bottom' })]),
};

/* 9 ─ Scrapbook: polaroid chồng nghiêng, băng keo, chữ tay */
const scrap: StyleDef = {
  id: 'scrap', name: 'Scrapbook', desc: 'Ảnh polaroid, giấy kraft, băng keo và nét viết tay.', texture: 'kraft',
  pal: { bg: '#D8BF9C', bg2: '#F3EADB', ink: '#4B3728', soft: '#7B6148', accent: '#C4574B', deep: '#6F8068' },
  fonts: { d: 'patrick', b: 'patrick', h: 'dancing' }, motifs: ['heart', 'daisy', 'star', 'arrow', 'leaf', 'bow'], rhythm: [2, 3, 1, 3, 2, 4], spreadEvery: 0,
  photos(c, ps, i) {
    const slots: Record<number, [number, number, number, number][]> = {
      1: [[110, 110, 580, -2.5]], 2: [[50, 60, 440, -5], [310, 470, 440, 4]],
      3: [[40, 50, 380, -6], [390, 190, 370, 5], [120, 540, 400, -3]], 4: [[40, 40, 350, -5], [410, 80, 350, 4], [50, 490, 350, 3], [410, 520, 350, -4]],
    };
    const st = slots[Math.min(4, ps.length)]!;
    const tapes = ['#E8C9C1', '#C9D3C2', '#F0DFB4', '#C7D3DC'];
    const els: El[] = [];
    ps.slice(0, 4).forEach((p, k) => {
      const [x, y, w, r] = st[k]!;
      const rr = ratio(p), pw = rr >= 1 ? w : w * 0.86;
      const inner = pw * 0.9, h = inner / rr + pw * 0.05 + pw * 0.17;
      const e = P(p, x, y, pw, Math.min(h, ps.length === 1 ? 760 : Math.min(470, 905 - y)), 'polaroid', { rot: r });
      els.push(e, TAPE(e.x + e.w / 2 - 60, e.y - 14, 120, tapes[(k + i) % 4]!, r + (k % 2 ? 4 : -3)));
    });
    return page('photos', i % 2 ? c.pal.bg2 : c.pal.bg, i % 2 ? 'paper' : 'kraft', [...els, T(uniq(ps).replace('\n', ' – '), 60, 922, 600, 50, { font: c.fonts.b, size: 30, color: c.pal.ink, rot: -1 }), S(mot(c, i), 670, 880, 84, c.pal.accent, c.pal.bg2, 12), ps.length < 3 && S(mot(c, i + 1), 40 + (i % 2) * 540, ps.length === 2 ? (i % 2 ? 110 : 640) : 830, 110, c.pal.deep, c.pal.bg2, -14)]);
  },
  full: (c, p) => page('full', c.pal.bg, 'kraft', [R(70, 70, 660, 800, '#FFFDF7', { rot: 2 }), P(p, 70, 80, 660, 760, 'polaroid', { rot: -1.5 }), TAPE(60, 90, 150, '#E8C9C1', -38), TAPE(600, 80, 150, '#C9D3C2', 36), T(cap(p), 80, 905, 640, 60, { font: c.fonts.h, size: 40, color: c.pal.ink, align: 'center' })]),
  opening: (c) => page('opening', c.pal.bg, 'kraft', [R(80, 110, 640, 780, '#FFFDF7', { rot: -1.2 }), TAPE(320, 92, 160, '#E8C9C1', -2), TF(c.title, 130, 190, 540, 180, 78, { font: c.fonts.d, color: c.pal.ink, align: 'center', lh: 1.15 }), S('scribble', 250, 330, 300, c.pal.accent), T(c.intro || c.sub, 140, 520, 520, 290, { font: c.fonts.b, size: 33, color: c.pal.ink, align: 'center', lh: 1.4 }), S('daisy', 600, 760, 150, '#FFFFFF', '#E9B44C', 10)]),
  chapter: (c, t, s, p) => page('chapter', c.pal.bg2, 'paper', [P(p, 150, 80, 500, 500, 'polaroid', { rot: 3 }), TAPE(330, 66, 140, '#C9D3C2', -2), TF(t, 80, 640, 640, 170, 78, { font: c.fonts.h, weight: 700, color: c.pal.accent, align: 'center' }), T(s, 80, 830, 640, 60, { font: c.fonts.b, size: 32, color: c.pal.ink, align: 'center' })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'kraft', [R(60, 60, 680, 880, '#FFFDF7', { rot: 0.8 }), TAPE(80, 44, 150, '#F0DFB4', -6), T(h, 110, 110, 580, 70, { font: c.fonts.h, weight: 700, size: 52, color: c.pal.accent }), T(x, 110, 205, 580, p ? 400 : 670, { font: c.fonts.b, size: 32, color: c.pal.ink, lh: 1.48 }), p && P(p, 330, 610, 380, 330, 'polaroid', { rot: 4, ax: 1 }), S('heart', 120, 800, 70, c.pal.accent, undefined, -10)]),
  ending: (c) => page('ending', c.pal.bg, 'kraft', [S('envelope', 260, 250, 280, '#FFFDF7', c.pal.accent, -4), T(c.outro || 'Giữ lại đây, để mai này mở ra xem.', 110, 580, 580, 200, { font: c.fonts.h, weight: 700, size: 52, color: c.pal.ink, align: 'center', lh: 1.3 })]),
};

/* 10 ─ Modern Magazine: tiêu đề khổng lồ, cột chữ, ảnh tràn nửa trang */
const mag: StyleDef = {
  id: 'mag', name: 'Modern Magazine', desc: 'Tạp chí ảnh: chữ lớn, cột báo, ảnh tràn mép.', texture: 'none',
  pal: { bg: '#F6F2EC', bg2: '#A8B5A2', ink: '#292724', soft: '#6E675F', accent: '#B65A44', deep: '#38443B' },
  fonts: { d: 'yeseva', b: 'viet', h: 'yeseva' }, motifs: ['quote'], rhythm: [1, 3, 2, 1, 4, 2], spreadEvery: 6,
  photos(c, ps, i) {
    if (ps.length === 1) {
      const e = P(ps[0], i % 2 ? 0 : 130, 0, 670, 780, 'none', { ax: i % 2 ? 0 : 1, ay: 0 });
      return page('photos', c.pal.bg, 'none', [e, LINE(60, 850, 680, c.pal.ink, 3), T(cap(ps[0]!), 60, 868, 480, 70, { size: 21, weight: 600, color: c.pal.ink, lh: 1.5 }), T(c.title, 460, 868, 280, 60, { size: 16, color: c.pal.soft, align: 'right' })]);
    }
    const b = boxes({ x: 0, y: 0, w: W, h: 800 }, ps, 6).map((q) => q);
    const dy = Math.min(...b.map((q) => q.y));
    b.forEach((q) => { q.y -= dy; });
    const y = under(b);
    return page('photos', c.pal.bg, 'none', [...place(ps, b, 'none'), T(uniq(ps), 60, y + 28, 420, 80, { size: 21, weight: 600, color: c.pal.ink, lh: 1.5 }), LINE(60, 940, 680, c.pal.ink, 3)]);
  },
  full: (c, p) => canFull(p) ? page('full', c.pal.ink, 'none', [BLEED(p), T(cap(p), 40, 930, 720, 40, { size: 19, weight: 600, color: '#fff' })]) : page('full', c.pal.bg2, 'none', [P(p, 0, 210, W, 600, 'none'), T(cap(p), 60, 90, 680, 80, { size: 24, weight: 600, color: c.pal.ink })]),
  opening: (c) => page('opening', c.pal.bg2, 'none', [TF(c.title, 50, 60, 700, 380, 118, { font: c.fonts.d, color: c.pal.ink, lh: 1.08 }), LINE(50, 480, 700, c.pal.ink, 4), T([c.dates, c.place, c.names].filter(Boolean).join('\n'), 50, 510, 230, 220, { size: 19, weight: 600, color: c.pal.ink, lh: 1.7 }), T(c.intro, 310, 510, 440, 420, { size: 23, color: c.pal.ink, lh: 1.75 })]),
  chapter: (c, t, s, p) => page('chapter', c.pal.accent, 'none', [P(p, 0, 0, W, 560, 'none', { ay: 0 }), TF(t, 50, 610, 700, 240, 96, { font: c.fonts.d, color: '#fff', lh: 1.1 }), T(s, 50, 890, 700, 50, { size: 21, weight: 600, color: '#fff' })]),
  journal: (c, x, h, p) => page('journal', c.pal.bg, 'none', [LINE(50, 60, 700, c.pal.ink, 4), TF(h, 50, 84, 500, 110, 50, { font: c.fonts.d, color: c.pal.accent }), p && P(p, 420, 210, 330, 400, 'none', { ay: 0 }), T(x, 50, 220, p ? 340 : 700, 700, { size: p ? 21 : 24, color: c.pal.ink, lh: 1.7 })]),
  ending: (c) => page('ending', c.pal.deep, 'none', [S('quote', 50, 150, 130, c.pal.bg2), TF(c.outro || 'Số tiếp theo: những ngày sắp tới.', 50, 310, 700, 420, 70, { font: c.fonts.d, color: c.pal.bg, lh: 1.2 }), LINE(50, 900, 700, c.pal.bg2, 3), T(c.sub, 50, 916, 700, 40, { size: 18, color: c.pal.bg2 })]),
};

export const STYLES: Record<string, StyleDef> = { luxe, warm, baby, cinema, film, travel, wedding, white, scrap, mag };
export const STYLE_LIST = Object.values(STYLES);
