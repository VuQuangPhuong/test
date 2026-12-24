import { describe, expect, it } from 'vitest';
import { ageAt, ageLabel, growthChapters, monthiversary } from '@/core/age';
import { dateFromFolder, dateFromText, epochToLocal, resolveTaken } from '@/core/dates';
import { clusterEvents, neutralTitle, onThisDay, pickBest } from '@/core/events';
import { dHash, hamming, sha256Hex, similarGroups } from '@/core/hash';
import { insertOrder } from '@/core/order';
import { buildSlides, CINE_DEFAULT, dedupe } from '@/core/playlist';
import { mergeRemote, toLocal, toServer } from '@/data/mapping';
import { writeFromTemplate } from '@/core/writer';
import { albumFolder, childFor, tidyName } from '@/core/folderAlbum';
import { suggestTemplates } from '@/themes/suggest';
import { TEMPLATE } from '@/themes/templates';
import { ph } from './util';

describe('ngày chụp', () => {
  const r = (o: Partial<Parameters<typeof resolveTaken>[0]>) => resolveTaken({ fileName: 'a.jpg', ...o });
  it('ưu tiên EXIF gốc, rồi metadata, tên file, thư mục, ngày sửa file', () => {
    const all = { exif: { DateTimeOriginal: '2024:05:01 08:09:10', CreateDate: '2024:06:01 00:00:00', OffsetTimeOriginal: '+09:00' }, fileName: 'IMG_20230101_101010.jpg', folderPath: '2022', mtime: 1 };
    expect(r(all)).toEqual({ takenAt: '2024-05-01T08:09:10', source: 'exif', guessed: false, tzOffset: 540 });
    expect(r({ ...all, exif: { CreateDate: '2024:06:01 07:00:00' } })).toMatchObject({ source: 'metadata', takenAt: '2024-06-01T07:00:00', guessed: false });
    expect(r({ ...all, exif: null })).toMatchObject({ source: 'filename', takenAt: '2023-01-01T10:10:10', guessed: true });
    expect(r({ folderPath: 'Anh/2022-07 Nha Trang', mtime: 5 })).toMatchObject({ source: 'folder', takenAt: '2022-07-01T12:00:00', guessed: true });
    expect(r({ mtime: Date.UTC(2021, 0, 1, 20) })).toMatchObject({ source: 'mtime', takenAt: '2021-01-02T03:00:00', guessed: true });
    expect(r({})).toMatchObject({ source: 'unknown', takenAt: '' });
  });
  it('EXIF rác hoặc ngày không tồn tại bị loại', () => {
    expect(r({ exif: { DateTimeOriginal: '0000:00:00 00:00:00' } }).source).toBe('unknown');
    expect(r({ exif: { DateTimeOriginal: '2023:02:31 10:00:00' }, fileName: '2023-02-28.jpg' }).source).toBe('filename');
  });
  it('giữ giờ địa phương khi chụp ở nước ngoài, không quy về giờ Việt Nam', () => expect(r({ exif: { DateTimeOriginal: '2024:07:01 23:50:00', OffsetTimeOriginal: '-07:00' } }).takenAt).toBe('2024-07-01T23:50:00'));
  it.each([['IMG_20240131_182233.jpg', '2024-01-31T18:22:33'], ['20240131_182233_HDR.jpg', '2024-01-31T18:22:33'], ['PXL_20240131_182233123.jpg', '2024-01-31T18:22:33'], ['Screenshot_2024-01-31-18-22-33.png', '2024-01-31T18:22:33'], ['IMG-20240131-WA0007.jpg', '2024-01-31T12:00:00'], ['WhatsApp Image 2024-01-31 at 18.22.33.jpeg', '2024-01-31T18:22:33'], ['Sinh nhật 31-01-2024.jpg', '2024-01-31T12:00:00'], ['zalo_1706700153000.jpg', epochToLocal(1706700153000)]])('đọc tên %s', (n, d) => expect(dateFromText(n)?.date).toBe(d));
  it.each(['IMG_1234.jpg', 'DSC09876.JPG', '20241331_101010.jpg', '0912345678.jpg'])('không đoán bừa %s', (n) => expect(dateFromText(n)).toBeNull());
  it('thư mục', () => { expect(dateFromFolder('Ảnh/Tháng 5-2023')).toBe('2023-05-01T12:00:00'); expect(dateFromFolder('2019/Đà Lạt')).toBe('2019-01-01T12:00:00'); expect(dateFromFolder('20230708 Đà Lạt/chọn')).toBe('2023-07-08T12:00:00'); expect(dateFromFolder('Đà Lạt')).toBeNull(); });
});

describe('tuổi của con theo lịch', () => {
  const b = '2024-01-31';
  it.each([['2024-01-31', 'Ngày con chào đời'], ['2024-02-01', 'Con được 1 ngày tuổi'], ['2024-02-07', 'Con được 7 ngày tuổi'], ['2024-02-29', 'Con tròn 1 tháng'], ['2024-04-05', 'Con được 2 tháng 5 ngày'], ['2024-07-31', 'Con tròn 6 tháng'], ['2025-01-31', 'Sinh nhật đầu tiên'], ['2026-01-31', 'Sinh nhật 2 tuổi'], ['2026-02-10', 'Con được 2 tuổi'], ['2029-02-05', 'Con được 5 tuổi'], ['2026-05-02', 'Con được 2 tuổi 3 tháng']])('%s → %s', (d, t) => expect(ageLabel(b, d)).toBe(t));
  it('sinh 29/02, tháng ngắn, trước khi sinh', () => { expect(monthiversary('2024-02-29', 12)).toBe('2025-02-28'); expect(ageAt('2024-02-29', '2025-02-28').years).toBe(1); expect(ageLabel(b, '2024-01-10')).toBe('Còn 3 tuần nữa là gặp con'); expect(ageLabel(b, '2020-01-01')).toBe(''); });
  it('chương nối liền nhau, không hở không chồng', () => { const c = growthChapters('2023-05-31', '2027-01-01'); for (let i = 1; i < c.length; i++) expect(Date.parse(c[i]!.from) - Date.parse(c[i - 1]!.to)).toBe(864e5); });
});

describe('sự kiện', () => {
  it('gom theo thời gian, tách khi xa nhau về nơi chốn', () => {
    const p = [ph('a', '2024-05-01T08:00:00'), ph('b', '2024-05-01T08:30:00'), ph('c', '2024-05-01T09:00:00'), ph('d', '2024-05-01T20:00:00')];
    expect(clusterEvents(p).map((e) => e.photoIds.join(''))).toEqual(['abc', 'd']);
    const gps = new Map([['a', { lat: 10.77, lng: 106.7 }], ['b', { lat: 10.77, lng: 106.7 }], ['c', { lat: 11.94, lng: 108.44 }]]);
    expect(clusterEvents(p.slice(0, 3), { gps }).length).toBe(2);
  });
  it('không gom ảnh chỉ có ngày sửa file; tên gợi ý trung tính', () => { expect(clusterEvents([{ ...ph('a', '2024-05-01T08:00:00'), takenSource: 'mtime' }])).toEqual([]); expect(neutralTitle('2024-05-04T16:00:00', '2024-05-04T17:00:00')).toBe('Một buổi chiều cuối tuần'); });
  it('ngày này năm xưa, kể cả 29/02', () => { const p = [ph('a', '2023-12-24T08:00:00'), ph('b', '2020-12-24T08:00:00'), ph('c', '2026-12-24T08:00:00'), ph('d', '2023-12-25T08:00:00')]; expect(onThisDay(p, '2026-12-24').map((g) => [g.ago, g.photos.length])).toEqual([[3, 1], [6, 1]]); expect(onThisDay([ph('x', '2024-02-29T08:00:00')], '2025-02-28').length).toBe(1); });
  it('chọn ảnh tiêu biểu giữ thứ tự và ưu tiên yêu thích', () => { const p = Array.from({ length: 100 }, (_, i) => ph('p' + i, `2024-01-01T00:00:${String(i % 60).padStart(2, '0')}`)); p[55]!.favorite = true; const r = pickBest(p, 10); expect(r).toHaveLength(10); expect(r).toContain(p[55]); });
});

describe('ảnh trùng', () => {
  it('SHA-256 chuẩn', async () => expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
  it('dHash và nhóm gần giống', () => {
    const g = Array.from({ length: 72 }, (_, i) => ((i * 37) % 91)), h = dHash(g); expect(h).toHaveLength(16); expect(hamming(h, h)).toBe(0);
    const it_ = (id: string, phash: string, w = 400, hh = 300) => ({ id, sha256: id, phash, w, h: hh });
    expect(similarGroups([it_('a', 'f0f0a5a5c3c33c3c'), it_('b', 'f0f0a5a5c3c33c3d'), it_('c', '0f0f5a5a3c3cc3c3'), it_('d', 'f0f0a5a5c3c33c3c', 300, 400), it_('e', '0000000000000000'), it_('f', '0000000000000000')])).toEqual([['a', 'b']]);
  });
  it('tìm đủ mọi cặp lệch ≤ 5 bit, nhanh với 20.000 ảnh', () => {
    let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, hex = () => Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');
    const items = Array.from({ length: 20000 }, (_, i) => ({ id: 'i' + i, sha256: '', phash: hex(), w: 4, h: 3 }));
    for (let i = 0; i < 50; i++) { const b = BigInt('0x' + items[i]!.phash) ^ (1n << BigInt(Math.floor(rnd() * 64))) ^ (1n << BigInt(Math.floor(rnd() * 64))); items.push({ id: 'k' + i, sha256: '', phash: b.toString(16).padStart(16, '0'), w: 4, h: 3 }); }
    const t = performance.now(), g = similarGroups(items); expect(performance.now() - t).toBeLessThan(1500);
    for (let i = 0; i < 50; i++) expect(g.some((x) => x.includes('i' + i) && x.includes('k' + i))).toBe(true);
  });
});

describe('thứ tự thủ công', () => {
  const l = [{ id: 'a', order: 1, takenAt: '2024-01-03' }, { id: 'b', order: 2, takenAt: '2024-01-01' }, { id: 'c', order: 3, takenAt: '2024-01-05' }];
  it('ảnh cũ chèn đúng chỗ, ảnh đã xếp giữ nguyên', () => { expect(insertOrder(l, '2024-01-04')).toBe(2.5); expect(insertOrder(l, '2023-01-01')).toBe(0); expect(insertOrder(l, '2025-01-01')).toBe(4); expect(insertOrder(l, '')).toBe(4); });
});

describe('trình chiếu', () => {
  const it_ = (id: string, x = {}) => ({ photo: { ...ph(id, '2024-01-01T00:00:00'), sha256: id, ...x } });
  it('bỏ ảnh trùng khi trộn nhiều album', () => expect(dedupe([it_('a'), it_('a'), it_('b', { sha256: 'a' }), it_('c', { phash: 'f0f0a5a5c3c33c3c' }), it_('d', { phash: 'f0f0a5a5c3c33c3d' }), it_('e')]).map((x) => x.photo.id)).toEqual(['a', 'c', 'e']));
  it('ghép ảnh dọc, tổng hợp theo phút', () => {
    const v = (i: number) => it_('v' + i, { w: 300, h: 400 }), h = (i: number) => it_('h' + i, { w: 400, h: 300 });
    const three = buildSlides([v(1), v(2), v(3), h(1), v(4)], { ...CINE_DEFAULT, portrait: 'three' }, true); expect(three.map((s) => s.items.length)).toEqual([3, 1, 1]);
    expect(buildSlides([v(1), v(2)], { ...CINE_DEFAULT, portrait: 'two' }, false)).toHaveLength(2);
    const many = Array.from({ length: 200 }, (_, i) => h(i)), m = buildSlides(many, { ...CINE_DEFAULT, sec: 5, minutes: 1 }, true); expect(m).toHaveLength(12);
  });
});

describe('thư mục thành album', () => {
  it.each([['2025-02 Da Lat', 'Da Lat'], ['02_GIA-DINH-DAM-CUOI', 'Gia Dinh Dam Cuoi'], ['BE NAMI', 'Be Nami'], ['20240810', 'Ngày 10.08.2024'], ['Hinh Anh Be Nami', 'Hinh Anh Be Nami'], ['2024', '2024'], ['03 - Sinh nhật', 'Sinh nhật'], ['30 ngày tuổi', '30 ngày tuổi']])('%s → %s', (a, b) => expect(tidyName(a)).toBe(b));
  it('bỏ qua tên thư mục chung chung', () => { expect(albumFolder(['VTP', 'BE NAMI', 'DCIM', '100HONOR'])).toEqual(['VTP', 'BE NAMI']); expect(albumFolder(['Camera'])).toEqual(['Camera']); });
  it('gắn hồ sơ con khi khớp đúng tên', () => { const k = [{ name: 'Nami' }, { name: 'An' }]; expect(childFor('Hinh Anh Be Nami', k)?.name).toBe('Nami'); expect(childFor('Hinh anh Nha Trang', k)).toBeUndefined(); });
  it('chọn mẫu theo tên không dấu', () => { const t = (title: string) => TEMPLATE[suggestTemplates({ title, tags: [], childId: null } as never, [])[0]!]!; expect(t('Dam Cuoi').group).toBe('Tình yêu'); expect(t('Be Nami').group).toBe('Em bé'); expect(t('Da Lat').group).toBe('Du lịch'); expect(t('Tet 2025').id).toBe('tet'); });
});

describe('đồng bộ', () => {
  const o = (patch: object, base: object) => ({ table: 'albums' as const, id: '1', op: 'patch' as const, patch: patch as never, base: base as never, at: 1 });
  it('hai máy sửa hai trường khác nhau: giữ cả hai', () => { const r = mergeRemote({ id: '1', title: 'Mới', intro: '' }, [o({ intro: 'A' }, { intro: '' })]); expect(r.row).toMatchObject({ title: 'Mới', intro: 'A' }); expect(r.conflicts).toEqual([]); });
  it('cùng trường: giữ bản máy này, ghi lại bản kia', () => { const r = mergeRemote({ id: '1', intro: 'B' }, [o({ intro: 'A' }, { intro: '' })]); expect(r.row.intro).toBe('A'); expect(r.conflicts).toEqual([{ field: 'intro', mine: 'A', theirs: 'B' }]); });
  it('ánh xạ cột không để lọt trường lạ', () => { const s = toServer('photos', { id: 'x', takenAt: 't', hack: 1, rev: 9 }); expect(s).toEqual({ id: 'x', taken_at: 't' }); expect(toLocal('photos', { id: 'x', taken_at: 't', rev: 2, family_id: 'f' })).toEqual({ id: 'x', takenAt: 't', rev: 2 }); });
});

describe('mẫu nhật ký', () => {
  const f = { dates: '20.02.2027', place: 'Đà Lạt', who: 'Ba, Mẹ và con', event: 'Chuyến du lịch đầu tiên của con', note: 'Con ngủ gần hết chuyến đi, Ba Mẹ thay nhau bế con và tranh thủ chụp hình' };
  it('dùng đúng thông tin đã cho', () => { const t = writeFromTemplate('trip', 'Ấm áp', f); for (const x of ['20.02.2027', 'Đà Lạt', 'Chuyến du lịch đầu tiên', 'Con ngủ gần hết chuyến đi']) expect(t).toContain(x); });
  it('không tự nhận là lần đầu, không bịa nơi chốn', () => { for (const k of ['intro', 'chapter', 'outro', 'letter', 'trip', 'month', 'year', 'growth']) for (const t of ['Ấm áp', 'Hài hước', 'Góc nhìn của Ba'] as const) expect(writeFromTemplate(k, t, { note: 'Cả nhà ăn cơm' })).not.toMatch(/lần đầu|đầu tiên|undefined|null/i); });
});
