import { devices, expect, test } from '@playwright/test';
import { fresh, jpegs, newAlbum, upload } from './fixtures';
const U = 'http://127.0.0.1:4174';
test.use({ baseURL: U + '/', permissions: ['clipboard-read', 'clipboard-write'] });
test.describe.configure({ mode: 'serial' });
const state = async () => (await (await fetch(U + '/__state')).json()) as { ops: { simple: number; advanced: number }; files: { k: string; type: string; exif: boolean }[]; json: { k: string; t: string }[] };
const api = (body: object, key?: string) => fetch(U + '/api/share', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-vtp-key': key } : {}) }, body: JSON.stringify(body) });

test('Vercel: tạo link có PIN, khách xem trên điện thoại, thêm ảnh thì link tự cập nhật, thu hồi thì mất', async ({ page, browser }) => {
  await fresh(page); const kin = await newAlbum(page, 'Nhật ký kín'), id = await newAlbum(page, 'Đà Lạt'); const f = await jpegs(page, Array.from({ length: 5 }, (_, i) => ({ name: `d${i}.jpg`, w: i ? 1600 : 300, h: i ? 1200 : 220, hue: i * 70, ex: { date: `2025:02:2${i} 08:00:00`, gps: [11.94, 108.44] as [number, number], model: 'MAY-ANH-BI-MAT' } })));
  await upload(page, [f[4]!], kin); await upload(page, f.slice(0, 3), id);
  await page.goto(`/#/album/${id}`); await page.getByRole('button', { name: 'Chia sẻ' }).first().click();
  await page.getByLabel('Mật khẩu chia sẻ').fill('sai-mat-khau'); await page.getByRole('button', { name: 'Tiếp tục' }).click(); await expect(page.getByText('Mật khẩu chia sẻ chưa đúng.')).toBeVisible();
  await page.getByLabel('Mật khẩu chia sẻ').fill('mat-khau-thu-nghiem'); await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await page.getByLabel('Gửi cho ai').fill('Ông bà Nội'); await page.getByLabel('Mã PIN').fill('246810'); await page.getByRole('button', { name: 'Tạo đường link' }).click(); await page.getByRole('button', { name: 'Mở quyền xem' }).click(); await expect(page.getByText('Đã tạo và sao chép đường link')).toBeVisible({ timeout: 20_000 });
  const url = await page.evaluate(() => navigator.clipboard.readText()), token = url.split('/s/')[1]!; expect(token).toMatch(/^[a-f0-9]{48}$/);
  let s = await state(); expect(s.files.filter((x) => x.k.startsWith('p/'))).toHaveLength(6); expect(s.files.some((x) => x.exif)).toBe(false); const l = s.json.find((x) => x.k.startsWith('l/'))!.t; for (const x of ['11.94', 'MAY-ANH', 'd1.jpg', '246810', 'Ông bà Nội', 'Nhật ký kín', token]) expect(l).not.toContain(x);
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'vi-VN' }), g = await ctx.newPage(); await g.goto(url);
  await g.getByLabel('Mã PIN').fill('111111'); await g.getByRole('button', { name: 'Mở album' }).click(); await expect(g.getByText('Mã PIN chưa đúng.')).toBeVisible(); expect((await api({ token, action: 'photos', albumId: id })).status).toBe(401);
  await g.getByLabel('Mã PIN').fill('246810'); await g.getByRole('button', { name: 'Mở album' }).click(); await expect(g.getByRole('heading', { name: 'Đà Lạt' }).first()).toBeVisible(); await expect(g.getByText('3 ảnh')).toBeVisible();
  await g.getByRole('radio', { name: 'Thư viện' }).or(g.getByRole('button', { name: 'Thư viện' })).first().click(); await expect.poll(() => g.evaluate(() => [...document.images].filter((i) => i.src.includes('/api/photo') && i.naturalWidth > 0).length)).toBe(3);
  const src = await g.evaluate(() => [...document.images].find((i) => i.src.includes('/api/photo'))!.src); expect((await fetch(src)).status).toBe(200); expect((await fetch(src.replace(/s=[^&]+/, 's=x'))).status).toBe(403); expect((await fetch(src.replace(/e=\d+/, 'e=9999999999999'))).status).toBe(403);
  const before = (await state()).ops.advanced; await page.reload(); await page.waitForTimeout(7000); expect((await state()).ops.advanced, 'không có gì đổi thì không được tốn lượt ghi').toBe(before);
  await upload(page, [f[3]!], id); await page.reload(); await expect.poll(async () => (await state()).files.filter((x) => x.k.startsWith('p/')).length, { timeout: 15_000 }).toBe(8);
  await expect.poll(async () => { await g.waitForTimeout(3000); await g.reload(); await g.waitForTimeout(800); return g.getByText('4 ảnh').isVisible(); }, { timeout: 40_000 }).toBe(true);
  await page.goto('/#/ca-nhan/chia-se'); await page.getByRole('button', { name: 'Thu hồi' }).click(); await page.locator('dialog').getByRole('button', { name: 'Thu hồi' }).last().click(); await expect(page.getByText('Đã thu hồi đường link')).toBeVisible();
  s = await state(); expect(s.files.map((x) => x.k)).toEqual(['index.json']); await g.waitForTimeout(500); expect((await api({ token, action: 'open' })).status).toBe(404); await g.reload(); await expect(g.getByText(/xin đường link mới/)).toBeVisible(); await ctx.close();
});
test('Vercel: người lạ không đăng, không liệt kê, không ghi ảnh được', async () => {
  for (const action of ['links', 'publish', 'revoke']) expect((await api({ action, id: 'x' })).status).toBe(401);
  expect((await fetch(U + '/api/photo?id=abcdefgh&v=t', { method: 'PUT', body: 'x' })).status).toBe(401);
  expect((await fetch(U + '/api/photo?id=../index.json&v=t')).status).toBe(403); expect((await api({ token: 'a'.repeat(48), action: 'open' })).status).toBe(404);
  expect((await fetch(U + '/api/photo?id=abcdefgh&v=t', { method: 'PUT', headers: { 'x-vtp-key': 'mat-khau-thu-nghiem' }, body: '<script>1</script>' })).status).toBe(400);
});
