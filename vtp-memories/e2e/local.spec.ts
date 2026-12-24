import { expect, test } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fresh, jpegs, newAlbum, rows, upload } from './fixtures';
type P = { id: string; w: number; h: number; takenAt: string; takenSource: string; takenGuessed: boolean; variants: string[]; bytes: number };
test.use({ serviceWorkers: 'block' });

test('khởi tạo 16 album, tạo album mới, mặc định riêng tư', async ({ page }) => {
  await fresh(page, { name: 'Bé Thử', birth: '2024-08-10' });
  const a = await rows<{ title: string; privacy: string }>(page, 'albums'); expect(a).toHaveLength(16); expect(a.every((x) => x.privacy === 'private')).toBe(true); expect(a.some((x) => x.title === 'Bé Thử – Hành trình khôn lớn')).toBe(true);
  await newAlbum(page, 'Một chiều ở nhà Ngoại'); expect((await rows(page, 'albums')).length).toBe(17);
});
test('tải lên 100 ảnh cùng lúc, nhập lại không tạo bản trùng', async ({ page }) => {
  await fresh(page); const id = await newAlbum(page, 'Trăm ảnh');
  const f = await jpegs(page, Array.from({ length: 100 }, (_, i) => ({ name: `IMG_${i}.jpg`, hue: i + 1, ex: { date: `2024:03:${String(1 + (i % 28)).padStart(2, '0')} 08:${String(i % 60).padStart(2, '0')}:00` } })));
  const t = Date.now(); await upload(page, f, id); console.log(`100 ảnh: ${Date.now() - t} ms`);
  expect(await rows(page, 'photos')).toHaveLength(100); expect(await rows(page, 'albumPhotos')).toHaveLength(100);
  await page.reload(); await upload(page, [...f.slice(0, 20), { ...f[0]!, name: 'ban-sao.jpg' }], id); await expect(page.getByText('21 ảnh trùng', { exact: false }).first()).toBeVisible(); expect(await rows(page, 'photos')).toHaveLength(100);
});
test('hai bản giống hệt trong cùng một lượt chỉ lưu một', async ({ page }) => { await fresh(page); const [a] = await jpegs(page, [{ name: 'a.jpg' }]); await upload(page, [a!, { ...a!, name: 'b.jpg' }, { ...a!, name: 'c.jpg' }]); expect(await rows(page, 'photos')).toHaveLength(1); });
test('ảnh lớn, ảnh không EXIF, ảnh sai hướng, file hỏng', async ({ page }) => {
  await fresh(page);
  const f = await jpegs(page, [{ name: 'lon.jpg', w: 8192, h: 6144, ex: { date: '2024:01:02 03:04:05' } }, { name: 'IMG_20230515_101112.jpg', hue: 5 }, { name: 'xoay.jpg', w: 800, h: 600, hue: 9, ex: { date: '2022:01:01 10:00:00', orientation: 6 } }]);
  await upload(page, [...f, { name: 'hong.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('không phải ảnh') }]);
  await expect(page.getByText('File lỗi hoặc không phải ảnh')).toBeVisible();
  const p = await rows<P>(page, 'photos'); expect(p).toHaveLength(3);
  const big = p.find((x) => x.w === 8192)!; expect(big.variants).toEqual(['thumb', 'preview', 'fhd', 'uhd', 'original']); expect(big.bytes).toBe(f[0]!.buffer.length);
  expect(p.find((x) => x.takenAt === '2023-05-15T10:11:12')).toMatchObject({ takenSource: 'filename', takenGuessed: true });
  const rot = p.find((x) => x.takenAt.startsWith('2022'))!; expect([rot.w, rot.h]).toEqual([600, 800]); expect(rot.variants).not.toContain('fhd');
  // Bản gốc còn nguyên từng byte; bản xem đã xoay đúng: dấu đỏ góc trên-trái của ảnh gốc nằm ở góc trên-phải.
  const chk = await page.evaluate(async (id) => { const d = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('vtp-memories'); r.onsuccess = () => ok(r.result); }); const get = (k: string) => new Promise<{ blob: Blob }>((ok) => { const q = d.transaction('files').objectStore('files').get(k); q.onsuccess = () => ok(q.result); }); const im = await createImageBitmap((await get(`${id}/thumb`)).blob), c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d')!; x.drawImage(im, 0, 0); return { px: [...x.getImageData(im.width - 8, 8, 1, 1).data], size: (await get(`${id}/original`)).blob.size }; }, rot.id);
  expect(chk.px[0]).toBeGreaterThan(200); expect(chk.px[1]).toBeLessThan(80); expect(chk.size).toBe(f[2]!.buffer.length);
});
test('thêm ảnh cũ vào album đã xếp tay: chèn đúng chỗ, giữ thứ tự và trang đã chỉnh', async ({ page }) => {
  await fresh(page); const id = await newAlbum(page, 'Xếp tay');
  await upload(page, await jpegs(page, [1, 3, 5, 7].map((d) => ({ name: `d${d}.jpg`, hue: d * 11, ex: { date: `2024:05:0${d} 09:00:00` } }))), id);
  await page.goto(`/#/album/${id}?xem=anh`); await page.getByRole('button', { name: 'Sắp xếp' }).click(); await page.locator('dialog li').nth(0).getByRole('button', { name: 'Đưa ra sau' }).click(); await page.getByRole('button', { name: 'Lưu thứ tự này' }).click();
  await upload(page, await jpegs(page, [{ name: 'cu.jpg', hue: 200, ex: { date: '2024:05:06 09:00:00' } }]), id);
  const ph = new Map((await rows<P>(page, 'photos')).map((p) => [p.id, p.takenAt.slice(8, 10)])), o = (await rows<{ photoId: string; order: number }>(page, 'albumPhotos')).sort((a, b) => a.order - b.order).map((x) => ph.get(x.photoId));
  expect(o).toEqual(['03', '01', '05', '06', '07']);
});
test('dòng thời gian, tuổi của con, tìm không dấu, thùng rác', async ({ page }) => {
  await fresh(page, { name: 'Bé Thử', birth: '2024-01-31' });
  await upload(page, await jpegs(page, [{ name: 'a.jpg', hue: 1, ex: { date: '2024:02:29 08:00:00' } }, { name: 'b.jpg', hue: 60, ex: { date: '2025:01:31 08:00:00' } }, { name: 'c.jpg', hue: 90, ex: { date: '2019:06:01 08:00:00' } }]));
  await page.goto('/#/dong-thoi-gian?chieu=cu'); await expect(page.getByText('Con tròn 1 tháng')).toBeVisible(); expect(await page.locator('main a[href^="#/nam/"]').allTextContents()).toEqual(['2019', '2024', '2025']);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await expect(page.getByText('Sinh nhật đầu tiên')).toBeVisible(); await page.evaluate(() => scrollTo(0, 0));
  await page.locator('[data-photo]').first().click(); await page.getByRole('button', { name: 'Thông tin ảnh' }).click(); await page.getByLabel('Địa điểm').fill('Đà Lạt'); await page.getByLabel('Địa điểm').blur();
  await page.getByRole('button', { name: 'Xóa', exact: true }).click(); await page.getByRole('button', { name: 'Bỏ vào thùng rác' }).click(); await page.getByRole('button', { name: 'Hoàn tác' }).click(); await page.keyboard.press('Escape');
  await page.goto('/#/tim?q=da%20lat'); await expect(page.getByRole('heading', { name: '1 ảnh' })).toBeVisible();
});
test('sao lưu rồi khôi phục trên máy trống', async ({ page, browser }) => {
  await fresh(page); await page.evaluate(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker; }); const id = await newAlbum(page, 'Cần giữ');
  const f = await jpegs(page, Array.from({ length: 6 }, (_, i) => ({ name: `s${i}.jpg`, hue: i * 40 + 3, ex: { date: `2023:0${i + 1}:01 08:00:00` } }))); await upload(page, f, id);
  await page.goto('/#/ca-nhan/sao-luu'); await page.evaluate(() => { Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }); });
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Sao lưu ngay' }).click()]); const path = (await d.path())!; expect(d.suggestedFilename()).toContain('vtpbackup.zip');
  const c2 = await browser.newContext({ baseURL: 'http://127.0.0.1:4173/', serviceWorkers: 'block' }), p2 = await c2.newPage(); await fresh(p2); await p2.goto('/#/ca-nhan/sao-luu');
  await p2.getByTestId('restore').setInputFiles({ name: 'b.zip', mimeType: 'application/zip', buffer: readFileSync(path) }); await p2.getByRole('button', { name: 'Khôi phục', exact: true }).click(); await expect(p2.getByText(/Đã khôi phục \d+ mục và 6 ảnh/)).toBeVisible({ timeout: 20_000 });
  const files = await rows<{ key: string; bytes: number }>(p2, 'files'); expect(files.filter((x) => x.key.endsWith('/original')).map((x) => x.bytes).sort()).toEqual(f.map((x) => x.buffer.length).sort());
  await p2.goto('/#/album'); await expect(p2.getByRole('heading', { name: 'Cần giữ' })).toBeVisible(); await c2.close();
});
test('xuất PDF in, ZIP, HTML offline', async ({ page, browser }) => {
  await fresh(page); const id = await newAlbum(page, 'Đem in'); await upload(page, await jpegs(page, Array.from({ length: 5 }, (_, i) => ({ name: `s${i}.jpg`, hue: i * 40 + 3, ex: { date: `2023:0${i + 1}:01 08:00:00`, gps: [11.94, 108.44] as [number, number] } }))), id);
  await page.goto(`/#/album/${id}`); const dl = async (b: string, yes?: string) => { await page.getByRole('button', { name: 'Tải về, in sách' }).click(); const w = page.waitForEvent('download'); await page.getByRole('button', { name: b }).click(); if (yes) await page.getByRole('button', { name: yes }).click(); const d = await w; await page.getByRole('button', { name: 'Đóng' }).click(); return readFileSync((await d.path())!); };
  await page.getByRole('button', { name: 'Tải về, in sách' }).click(); await page.getByLabel('Độ nét').selectOption('150'); const w = page.waitForEvent('download'); await page.getByRole('button', { name: 'Tạo PDF' }).click(); const pdf = readFileSync((await (await w).path())!); await page.getByRole('button', { name: 'Đóng' }).click();
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(pdf.length).toBeGreaterThan(50_000);
  const { unzipSync } = await import('fflate'); const light = unzipSync(await dl('Ảnh gọn, không kèm GPS')); expect(Object.keys(light).filter((k) => k.endsWith('.webp'))).toHaveLength(5); for (const [k, v] of Object.entries(light)) if (k.endsWith('.webp')) expect(Buffer.from(v).includes('Exif')).toBe(false);
  const orig = unzipSync(await dl('Ảnh gốc và nhật ký')); expect(Object.keys(orig).filter((k) => k.endsWith('.jpg'))).toHaveLength(5);
  const html = unzipSync(await dl('Tạo album HTML', 'Tôi hiểu, tạo file')); expect(Object.keys(html)).toContain('index.html');
  const c = await browser.newContext(), p = await c.newPage(), errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message)); await p.setContent(Buffer.from(html['index.html']!).toString()); await p.getByRole('button', { name: 'Đem in' }).click(); await expect(p.locator('.g img')).toHaveCount(5); expect(errs).toEqual([]); await c.close();
});
test('ảnh HEIC: chuyển đổi để xem, đọc đúng ngày, giữ nguyên bản gốc', async ({ page }) => {
  const { HEIC } = await import('./heic'); await fresh(page); const buffer = Buffer.from(HEIC, 'base64'); await upload(page, [{ name: 'IMG.heic', mimeType: 'image/heic', buffer }]);
  const [p] = await rows<P>(page, 'photos'); expect(p).toMatchObject({ w: 320, h: 240, takenAt: '2024-08-10T18:20:00', takenSource: 'exif', bytes: buffer.length }); expect(p!.variants).toEqual(['thumb', 'original']);
});
test('video: đọc thời lượng, tạo ảnh đại diện, xem và trình chiếu', async ({ page }) => {
  await fresh(page); const id = await newAlbum(page, 'Có video');
  const v = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d')!, st = c.captureStream(20), type = ['video/mp4;codecs=vp9', 'video/webm;codecs=vp9'].find((t) => MediaRecorder.isTypeSupported(t))!, r = new MediaRecorder(st, { mimeType: type }), out: Blob[] = []; r.ondataavailable = (e) => out.push(e.data);
    const t = setInterval(() => { x.fillStyle = `hsl(${performance.now() / 8} 60% 60%)`; x.fillRect(0, 0, 480, 270); }, 40); r.start(); await new Promise((ok) => setTimeout(ok, 1800)); const done = new Promise((ok) => { r.onstop = ok; }); r.stop(); await done; clearInterval(t);
    const u = new Uint8Array(await new Blob(out).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { type: type.split(';')[0]!, b: btoa(s) };
  });
  const buffer = Buffer.from(v.b, 'base64'), ext = v.type.split('/')[1]!; await upload(page, [{ name: `VID_20240506_070809.${ext}`, mimeType: v.type, buffer }], id);
  const [p] = await rows<P & { kind: string; durationSec: number }>(page, 'photos'); expect(p).toMatchObject({ kind: 'video', w: 480, h: 270, bytes: buffer.length }); expect(p!.durationSec).toBeGreaterThan(1); expect(p!.variants).toContain('thumb'); expect(p!.takenAt).toMatch(/^20/);
  await page.goto(`/#/album/${id}?xem=anh`); await page.locator('[data-photo]').click(); await expect.poll(() => page.locator('video').evaluate((x: HTMLVideoElement) => x.readyState)).toBeGreaterThan(1); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Trình chiếu' }).click(); await expect.poll(() => page.locator('.cine video').evaluate((x: HTMLVideoElement) => x.currentTime)).toBeGreaterThan(0.2);
});
test('thư mục đồng bộ: chọn một lần, tự tạo album, mở lại trang là tự thêm ảnh mới', async ({ playwright }) => {
  // Cần hồ sơ trình duyệt thật: ở chế độ ẩn danh, Chrome sập khi đọc lại quyền thư mục đã lưu trong IndexedDB.
  const ctx = await playwright.chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'vtp-prof-')), { baseURL: 'http://127.0.0.1:4173/', viewport: { width: 1366, height: 820 }, serviceWorkers: 'block', executablePath: process.env.CHROME_BIN }), page = ctx.pages()[0]!;
  // Dùng thư mục riêng của trình duyệt thay cho hộp chọn thư mục, vốn không tự động hóa được.
  await page.addInitScript(() => { Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('VTP_MEMORIES', { create: true }) }); });
  await fresh(page, { name: 'Nami', birth: '2024-08-10' });
  const put = (dir: string, f: { name: string; buffer: Buffer }) => page.evaluate(async ([d, n, b]) => { let h = await (await navigator.storage.getDirectory()).getDirectoryHandle('VTP_MEMORIES', { create: true }); for (const x of d!.split('/').filter(Boolean)) h = await h.getDirectoryHandle(x, { create: true }); const w = await (await h.getFileHandle(n!, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b!), (c) => c.charCodeAt(0))); await w.close(); }, [dir, f.name, f.buffer.toString('base64')]);
  const f = await jpegs(page, Array.from({ length: 5 }, (_, i) => ({ name: `f${i}.jpg`, hue: i * 61 + 5, ex: { date: `2025:02:2${i} 08:00:00` } })));
  await put('02_DAM CUOI', f[0]!); await put('Hinh Anh Be Nami/DCIM', f[1]!); await put('2025-02 Da Lat', f[2]!);
  await page.goto('/#/them'); await page.getByRole('button', { name: 'Thêm thư mục' }).click(); await expect(page.getByText('Đã thêm 3 ảnh và xếp vào album')).toBeVisible({ timeout: 15_000 });
  type A = { id: string; title: string; templateId: string; privacy: string; childId?: string }; const al = await rows<A>(page, 'albums'), by = async (t: string) => { const a = (await rows<A>(page, 'albums')).find((x) => x.title === t)!; return (await rows<{ albumId: string }>(page, 'albumPhotos')).filter((x) => x.albumId === a.id).length; };
  expect(al).toHaveLength(18); expect(al.find((a) => a.title === 'Dam Cuoi')).toMatchObject({ privacy: 'private' }); expect(['love-story', 'chung-doi', 'forever', 'wedding-memories', 'hai-chung-ta']).toContain(al.find((a) => a.title === 'Dam Cuoi')!.templateId); expect(await by('Nami – Hành trình khôn lớn')).toBe(1); expect(await by('Da Lat')).toBe(1);
  await put('2025-02 Da Lat', f[3]!); await put('2025-02 Da Lat', f[4]!); await page.goto('/#/'); await page.reload(); await expect(page.getByText('Đã tự thêm 2 ảnh mới từ thư mục')).toBeVisible({ timeout: 15_000 }); expect(await by('Da Lat')).toBe(3); expect(await rows(page, 'albums')).toHaveLength(18);
  await ctx.close();
});
test('thư mục chia sẻ: chỉ album được chọn thành PDF, có ảnh mới thì tự ghi lại, bỏ chọn thì xóa, không đụng file khác', async ({ playwright }) => {
  test.setTimeout(90_000);
  const ctx = await playwright.chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'vtp-prof-')), { baseURL: 'http://127.0.0.1:4173/', viewport: { width: 1366, height: 820 }, serviceWorkers: 'block', executablePath: process.env.CHROME_BIN }), page = ctx.pages()[0]!;
  await page.addInitScript(() => { Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async (o: { id: string }) => { const r = await navigator.storage.getDirectory(), goc = await r.getDirectoryHandle('GOC', { create: true }); return o.id === 'vtp' ? goc : sessionStorage.getItem('nham') ? goc.getDirectoryHandle('con', { create: true }) : r.getDirectoryHandle('VTP_CHIA_SE', { create: true }); } }); });
  const ls = () => page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('VTP_CHIA_SE', { create: true }), out: Record<string, { n: number; at: number; head: string; gps: boolean }> = {}; for await (const h of (d as unknown as { values(): AsyncIterable<FileSystemFileHandle> }).values()) { try { const f = await h.getFile(), t = new TextDecoder('latin1').decode(await f.arrayBuffer()); out[h.name] = { n: f.size, at: f.lastModified, head: t.slice(0, 5), gps: /Exif|MAY-ANH/.test(t) }; } catch { /* file vừa bị ứng dụng xóa trong lúc đang đọc */ } } return out; });
  await fresh(page); const kin = await newAlbum(page, 'Riêng tư'), id = await newAlbum(page, 'Đà Lạt'), f = await jpegs(page, Array.from({ length: 5 }, (_, i) => ({ name: `s${i}.jpg`, w: 1600, h: 1200, hue: i * 67, ex: { date: `2025:02:2${i} 08:00:00`, gps: [11.94, 108.44] as [number, number], model: 'MAY-ANH' } })));
  await upload(page, [f[4]!], kin); await page.goto('/#/'); await upload(page, f.slice(0, 3), id);
  // File có sẵn, trùng tên với album: không được ghi đè.
  await page.evaluate(async () => { const r = await navigator.storage.getDirectory(), d = await r.getDirectoryHandle('VTP_CHIA_SE', { create: true }), w = await (await d.getFileHandle('Đà Lạt.pdf', { create: true })).createWritable(); await w.write('cua toi'); await w.close(); });
  await page.goto('/#/them'); await page.getByRole('button', { name: 'Thêm thư mục' }).click(); await expect(page.getByText('Không có ảnh mới')).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('nham', '1')); await page.goto('/#/ca-nhan/chia-se'); await page.getByRole('button', { name: 'Chọn thư mục chia sẻ' }).click(); await expect(page.getByText(/dính với thư mục ảnh gốc/)).toBeVisible(); await page.evaluate(() => sessionStorage.removeItem('nham'));
  await page.getByRole('button', { name: 'Chọn thư mục chia sẻ' }).click(); await expect(page.getByText('Album trong thư mục chia sẻ')).toBeVisible(); expect(Object.keys(await ls())).toEqual(['Đà Lạt.pdf']);
  await page.goto(`/#/album/${id}`); await page.getByRole('button', { name: 'Chia sẻ' }).first().click(); await page.getByRole('switch', { name: /Đưa vào/ }).click(); await page.getByRole('button', { name: 'Đưa vào', exact: true }).click(); await expect(page.getByText('Thư mục chia sẻ đã cập nhật')).toBeVisible({ timeout: 30_000 });
  const a = await ls(); expect(Object.keys(a).sort()).toEqual(['Đà Lạt (2).pdf', 'Đà Lạt.pdf']); expect(a['Đà Lạt.pdf']!.n).toBe(7); expect(a['Đà Lạt (2).pdf']).toMatchObject({ head: '%PDF-', gps: false });
  await page.getByLabel(/Dán link OneDrive/).fill('https://example.com/f/abc'); await page.getByRole('button', { name: 'Lưu link' }).click(); await expect(page.getByRole('button', { name: 'Sao chép link' })).toBeVisible();
  await page.reload(); await page.waitForTimeout(8500); expect((await ls())['Đà Lạt (2).pdf']!.at, 'không đổi thì không ghi lại').toBe(a['Đà Lạt (2).pdf']!.at);
  await upload(page, [f[3]!], id); await page.goto('/#/ca-nhan/chia-se'); await page.getByRole('button', { name: 'Cập nhật ngay' }).click(); await expect(page.getByText('Thư mục chia sẻ đã cập nhật')).toBeVisible({ timeout: 30_000 }); expect((await ls())['Đà Lạt (2).pdf']!.at).toBeGreaterThan(a['Đà Lạt (2).pdf']!.at);
  await page.getByRole('switch', { name: 'Đà Lạt' }).click(); await expect.poll(async () => Object.keys(await ls())).toEqual(['Đà Lạt.pdf']); expect((await ls())['Đà Lạt.pdf']!.n).toBe(7); await ctx.close();
});
