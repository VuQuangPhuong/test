import { expect, type Page, test } from '@playwright/test';
import { fresh, jpegs, newAlbum, rows, upload } from './fixtures';

async function two(page: Page) {
  await fresh(page); const a = await newAlbum(page, 'Album A');
  const f = await jpegs(page, [[1600, 900], [900, 1600], [1000, 1000], [900, 1500], [900, 1400]].map(([w, h], i) => ({ name: `i${i}.jpg`, w, h, hue: i * 47 + 2, ex: { date: `2024:0${i + 1}:01 08:00:00` } }))); await upload(page, f, a);
  const b = await newAlbum(page, 'Album B'); await upload(page, [...f.slice(0, 2), ...(await jpegs(page, [{ name: 'z.jpg', w: 1600, h: 900, hue: 301, ex: { date: '2024:09:01 08:00:00' } }]))], b); return { a, b };
}
test.describe('trình chiếu', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  test('trộn nhiều album không lặp ảnh; phím điều khiển; ảnh dọc, ngang, vuông không méo', async ({ page }) => {
    await two(page); await page.goto('/#/trinh-chieu'); await page.getByRole('radio', { name: /Tự chọn album/ }).click(); await page.getByRole('button', { name: /Album A/ }).click(); await page.getByRole('button', { name: /Album B/ }).click(); await page.getByRole('button', { name: 'Bắt đầu trình chiếu' }).click();
    const cine = page.getByRole('region', { name: 'Trình chiếu Cinema Memories' }); await expect(cine.getByText('1/6')).toBeVisible(); await page.keyboard.press(' ');
    for (let i = 0; i < 5; i++) { await page.waitForTimeout(1700); for (const r of await cine.locator('img').evaluateAll((l) => (l as HTMLImageElement[]).filter((x) => x.naturalWidth && !x.style.filter.includes('blur')).map((x) => ({ fit: x.style.objectFit, n: x.naturalWidth / x.naturalHeight, w: x.clientWidth, h: x.clientHeight })))) if (r.fit === 'cover') { const box = r.w / r.h; expect(Math.min(r.n / box, box / r.n)).toBeGreaterThan(0.84); } else expect(r.fit).toBe('contain'); await page.keyboard.press('ArrowRight'); }
    await expect(cine.getByText('6/6')).toBeVisible(); await page.keyboard.press('ArrowLeft'); await expect(cine.getByText('5/6')).toBeVisible(); await page.keyboard.press('Escape'); await expect(cine).toHaveCount(0);
  });
  test('ba ảnh dọc cùng lúc trên màn hình 16:9, tự chuyển ảnh, album ẩn không lọt vào', async ({ page }) => {
    const { b } = await two(page); await page.goto(`/#/album/${b}`); await page.getByRole('button', { name: 'Sửa thông tin album' }).click(); await page.getByRole('switch', { name: /Ẩn album/ }).click(); await page.getByRole('button', { name: 'Lưu album' }).click();
    await page.evaluate(() => localStorage.setItem('vtp.cinema', JSON.stringify({ sec: 2, portrait: 'three', fx: 'crossfade' }))); await page.goto('/#/trinh-chieu'); await page.reload(); await page.getByRole('radio', { name: /Theo dòng thời gian/ }).click(); await page.getByRole('button', { name: 'Bắt đầu trình chiếu' }).click();
    const cine = page.getByRole('region', { name: 'Trình chiếu Cinema Memories' }); await expect(cine.getByText(/^1\//)).toBeVisible(); await expect(cine.getByText(/^2\//)).toBeVisible({ timeout: 4000 }); await expect(cine.getByText('Album B')).toHaveCount(0);
  });
});
test('Studio: kéo, xoay, hoàn tác, chèn chữ và hình, tự lưu, khóa trang', async ({ page }) => {
  await fresh(page); const id = await newAlbum(page, 'Thiết kế'); await upload(page, await jpegs(page, Array.from({ length: 8 }, (_, i) => ({ name: `s${i}.jpg`, w: 1200, h: 900, hue: i * 40 + 3, ex: { date: `2023:0${i + 1}:01 08:00:00` } }))), id);
  await page.goto(`/#/studio/${id}`); await page.getByRole('button', { name: 'Trang 4', exact: true }).click();
  const el = page.locator('[data-el="photo"]').first(), box0 = (await el.boundingBox())!; await page.mouse.move(box0.x + box0.width / 2, box0.y + box0.height / 2); await page.mouse.down(); await page.mouse.move(box0.x + box0.width / 2 + 37, box0.y + box0.height / 2 + 53, { steps: 6 }); await page.mouse.up();
  const box1 = (await el.boundingBox())!; expect(Math.abs(box1.y - box0.y - 53)).toBeLessThan(8); await page.keyboard.press('Control+z'); expect(Math.abs((await el.boundingBox())!.y - box0.y)).toBeLessThan(1); await page.keyboard.press('Control+y'); expect(Math.abs((await el.boundingBox())!.y - box1.y)).toBeLessThan(1);
  await page.locator('[data-page]').click({ position: { x: 4, y: 4 } }); await page.getByRole('radio', { name: 'Chữ' }).click(); await page.getByRole('button', { name: 'Chữ viết tay' }).click(); await page.getByLabel('Nội dung').fill('Thương con nhất đời'); await page.getByRole('button', { name: 'Xong' }).click(); await page.getByRole('radio', { name: 'Hình' }).click(); await page.getByRole('button', { name: 'Trái tim', exact: true }).click(); await page.getByRole('button', { name: 'Xong' }).click(); await page.getByRole('radio', { name: 'Trang', exact: true }).click(); await page.getByRole('button', { name: 'Khóa trang' }).click();
  await expect(page.getByText('Đã lưu')).toBeVisible(); await page.goto(`/#/album/${id}`); const b = (await rows<{ pages: { locked?: boolean; els: { type: string; text?: string }[] }[] }>(page, 'books'))[0]!; expect(b.pages[3]!.locked).toBe(true); expect(b.pages[3]!.els.some((e) => e.text === 'Thương con nhất đời')).toBe(true);
  // Thêm ảnh sau khi khóa: trang đã khóa không đổi
  await upload(page, await jpegs(page, [{ name: 'moi.jpg', hue: 333, ex: { date: '2022:01:01 08:00:00' } }]), id); await page.goto(`/#/studio/${id}`); await expect(page.locator('[data-page]')).toBeVisible(); await expect(page.getByRole('list').filter({ hasText: 'Bìa' }).getByText('Thương con nhất đời')).toHaveCount(1);
});
test('nhật ký theo mẫu: luôn là bản nháp cho tới khi duyệt', async ({ page }) => {
  await fresh(page); const id = await newAlbum(page, 'Đà Lạt'); await upload(page, await jpegs(page, [{ name: 'a.jpg', ex: { date: '2027:02:20 08:00:00' } }, { name: 'b.jpg', hue: 99, ex: { date: '2027:02:20 09:00:00' } }]), id);
  await page.goto(`/#/album/${id}?xem=chuyen`); await page.getByRole('button', { name: 'Viết nhật ký' }).click(); await page.getByLabel('Viết gì').selectOption('trip'); await page.getByLabel('Kỷ niệm muốn nhắc').fill('Con ngủ gần hết chuyến đi'); await page.getByRole('button', { name: 'Viết theo mẫu có sẵn' }).click(); await expect(page.getByLabel(/Bản nháp theo mẫu/)).toHaveValue(/Con ngủ gần hết chuyến đi/);
  await expect.poll(async () => (await rows<{ status: string }>(page, 'drafts')).map((d) => d.status)).toEqual(['draft']); expect((await rows<{ journal?: string; title: string }>(page, 'albums')).find((a) => a.title === 'Đà Lạt')!.journal).toBeFalsy();
  await page.getByRole('button', { name: 'Duyệt và đưa vào album' }).click(); await expect(page.locator('article').getByText(/Con ngủ gần hết chuyến đi/)).toBeVisible();
});
test('PWA: đủ điều kiện cài đặt, mở và xem được khi mất mạng, nhận ảnh chia sẻ', async ({ page, context }) => {
  await fresh(page); const id = await newAlbum(page, 'Ngoại tuyến'); await upload(page, await jpegs(page, [{ name: 'a.jpg', ex: { date: '2024:02:20 08:00:00' } }, { name: 'b.jpg', hue: 99, ex: { date: '2024:02:21 09:00:00' } }]), id);
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cdp = await context.newCDPSession(page), man = await cdp.send('Page.getAppManifest'); expect(man.errors).toEqual([]); const inst = (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito'); expect(inst).toEqual([]);
  expect(JSON.parse(man.data!).share_target.params.files[0].accept).toContain('image/*');
  await context.setOffline(true); await page.goto(`/#/album/${id}`); await page.reload(); await expect(page.locator('h1')).toHaveText('Ngoại tuyến'); await expect(page.locator('[aria-roledescription="cuốn sách"] img').first()).toBeVisible(); await page.getByRole('button', { name: 'Trình chiếu' }).click(); await expect(page.getByText('1/2')).toBeVisible(); await page.keyboard.press('Escape'); await context.setOffline(false);
  // Mô phỏng Android gửi ảnh qua Web Share Target
  const [s] = await jpegs(page, [{ name: 'tu-zalo.jpg', hue: 222, ex: { date: '2024:03:03 08:00:00' } }]);
  await page.evaluate(async (b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), f = document.createElement('form'); f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = '/share-target'; const i = document.createElement('input'); i.type = 'file'; i.name = 'media'; const d = new DataTransfer(); d.items.add(new File([u], 'tu-zalo.jpg', { type: 'image/jpeg' })); i.files = d.files; f.append(i); document.body.append(f); f.submit(); }, s!.buffer.toString('base64'));
  await expect(page.getByText('Đã xong 1/1')).toBeVisible(); expect(await rows(page, 'photos')).toHaveLength(3);
});
for (const [n, w, h, m] of [['điện thoại dọc', 412, 915, true], ['điện thoại ngang', 915, 412, true], ['máy tính bảng', 820, 1180, true], ['laptop', 1366, 768, false], ['màn hình 2K', 2560, 1440, false], ['4K', 3840, 2160, false]] as const) test(`không tràn ngang trên ${n}`, async ({ browser }) => {
  const c = await browser.newContext({ baseURL: 'http://127.0.0.1:4173/', viewport: { width: w, height: h }, isMobile: m, hasTouch: m, serviceWorkers: 'block' }), page = await c.newPage(); const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('/'); await page.evaluate(() => localStorage.setItem('vtp.mode', 'demo')); await page.reload(); await expect(page.getByRole('heading', { name: 'Chuyện nhà mình' })).toBeVisible({ timeout: 50_000 });
  const al = (await rows<{ id: string; title: string }>(page, 'albums', 'vtp-memories-demo')).find((a) => a.title.startsWith('Đà Lạt'))!.id;
  for (const u of ['', 'album', `album/${al}`, `album/${al}?xem=chuyen`, `album/${al}?xem=anh`, 'dong-thoi-gian', 'con', 'sang-tao', 'them', 'trinh-chieu', 'ca-nhan', 'ca-nhan/luu-tru', 'giao-dien', 'nam/2025', 'so-sanh', 'noi-da-qua', 'tim', 'huong-dan', `studio/${al}`]) { await page.goto(`/#/${u}`); await page.waitForTimeout(220); const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); expect(o, u).toBeLessThanOrEqual(0); }
  expect(errs).toEqual([]); await c.close();
});
