import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, type Page, test } from '@playwright/test';
import { device, jpegs, newAlbum, rows, SB, upload } from './fixtures';

test.skip(!SB.url || !SB.anon || !SB.service, 'Cần Supabase chạy thật: npx supabase start rồi đặt SB_URL, SB_ANON, SB_SERVICE');
test.describe.configure({ mode: 'serial' });
const run = Date.now().toString(36), pass = 'Mat-khau-' + run, mail = (n: string) => `${n}-${run}@vtp.test`;
let admin: SupabaseClient, albumId = '';
const PHONE = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true };
test.beforeAll(async () => { admin = createClient(SB.url!, SB.service!, { auth: { persistSession: false } }); await admin.from('families').delete().neq('id', '00000000-0000-0000-0000-000000000000'); for (const n of ['ba', 'me', 'ong']) await admin.auth.admin.createUser({ email: mail(n), password: pass, email_confirm: true, user_metadata: { name: n } }); });
async function login(page: Page, who: string, first = false) { await page.goto('/'); await page.getByRole('button', { name: 'Đăng nhập vào gia đình' }).click(); await page.getByLabel('Email').fill(mail(who)); await page.getByLabel('Mật khẩu').fill(pass); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); if (first) await page.getByRole('button', { name: 'Tạo gia đình' }).click(); await expect(page.getByRole('link', { name: 'Tìm kiếm' })).toBeVisible({ timeout: 15_000 }); }
const idle = (p: Page) => expect.poll(async () => (await rows(p, 'outbox')).length + (await rows(p, 'uploads')).length, { timeout: 40_000 }).toBe(0);
const at = (p: Page, id: string) => rows<{ id: string; title: string; intro?: string; journal?: string; privacy: string }>(p, 'albums').then((a) => a.find((x) => x.id === id));
const edit = async (p: Page, id: string, label: string, v: string) => { await p.goto(`/#/album/${id}`); await p.getByRole('button', { name: 'Sửa thông tin album' }).click(); await p.getByLabel(label).fill(v); await p.getByRole('button', { name: 'Lưu album' }).click(); await expect(p.locator('dialog')).toHaveCount(0); };

test('cập nhật trên laptop, xem trên điện thoại và ngược lại, theo thời gian thực', async ({ browser }) => {
  const lap = await device(browser), pho = await device(browser, PHONE);
  await login(lap.page, 'ba', true); await login(pho.page, 'ba');
  albumId = await newAlbum(lap.page, 'Hai thiết bị'); await upload(lap.page, await jpegs(lap.page, Array.from({ length: 4 }, (_, i) => ({ name: `a${i}.jpg`, w: 1600, h: 1200, hue: i * 50 + 1, ex: { date: `2024:0${i + 1}:05 08:00:00`, gps: [11.94, 108.44] as [number, number] } }))), albumId); await idle(lap.page);
  await pho.page.goto(`/#/album/${albumId}?xem=anh`); await expect(pho.page.locator('[data-photo] img')).toHaveCount(4, { timeout: 20_000 }); await expect.poll(() => pho.page.locator('[data-photo] img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  expect(await rows(pho.page, 'files')).toHaveLength(0); // điện thoại chưa tải bản gốc nào
  await pho.page.locator('[data-photo]').first().click(); await pho.page.getByRole('button', { name: 'Yêu thích', exact: true }).click(); await pho.page.keyboard.press('Escape');
  await upload(pho.page, await jpegs(pho.page, [{ name: 'dt.jpg', hue: 280, ex: { date: '2024:02:20 08:00:00' } }]), albumId);
  await lap.page.goto(`/#/album/${albumId}?xem=anh`); await expect(lap.page.locator('[data-photo]')).toHaveCount(5, { timeout: 20_000 }); await expect.poll(async () => (await rows<{ favorite: boolean }>(lap.page, 'photos')).filter((p) => p.favorite).length).toBe(1);
  // Hai máy ngoại tuyến sửa hai trường khác nhau, rồi cùng một trường
  await lap.ctx.setOffline(true); await pho.ctx.setOffline(true); await edit(lap.page, albumId, 'Lời mở đầu', 'Từ laptop'); await edit(pho.page, albumId, 'Lời kết', 'Từ điện thoại'); await edit(lap.page, albumId, 'Nhật ký', 'Bản laptop'); await edit(pho.page, albumId, 'Nhật ký', 'Bản điện thoại');
  await lap.ctx.setOffline(false); await idle(lap.page); await pho.ctx.setOffline(false); await idle(pho.page);
  await expect.poll(async () => { const a = await at(lap.page, albumId); return [a?.intro, (a as { outro?: string })?.outro]; }, { timeout: 15_000 }).toEqual(['Từ laptop', 'Từ điện thoại']); expect((await rows(pho.page, 'conflicts')).length + (await rows(lap.page, 'conflicts')).length).toBeGreaterThan(0);
  await lap.ctx.close(); await pho.ctx.close();
});
test('mất mạng giữa lúc tải lên rồi tiếp tục, bản gốc trên máy chủ còn nguyên', async ({ browser }) => {
  const d = await device(browser), p = d.page; await login(p, 'ba'); await expect.poll(async () => (await rows(p, 'albums')).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const f = await jpegs(p, Array.from({ length: 12 }, (_, i) => ({ name: `m${i}.jpg`, w: 3000, h: 2250, hue: i * 29 + 400, ex: { date: `2023:01:${String(i + 1).padStart(2, '0')} 08:00:00` } })));
  // Một file lớn hơn 6 MB để đi đường tải lên từng phần
  f.push({ name: 'rat-lon.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([f[0]!.buffer, Buffer.from(Array.from({ length: 9_000_000 }, (_, i) => (i * 31) & 255))]) });
  let n = 0; p.on('requestfinished', (r) => { if (r.url().includes('/storage/v1/')) n++; });
  await p.goto('/#/them'); await p.waitForTimeout(200); await p.getByTestId('file').setInputFiles(f); await expect.poll(() => n, { timeout: 30_000, intervals: [30] }).toBeGreaterThan(6); await d.ctx.setOffline(true); await p.waitForTimeout(1500); const left = (await rows(p, 'uploads')).length; expect(left).toBeGreaterThan(0); await d.ctx.setOffline(false); await idle(p);
  const big = (await rows<{ id: string; bytes: number }>(p, 'photos')).sort((a, b) => b.bytes - a.bytes)[0]!, fam = (await admin.from('families').select('id').single()).data!.id; const o = await admin.storage.from('family').download(`${fam}/${big.id}/original`); expect(Buffer.from(await o.data!.arrayBuffer()).equals(f[12]!.buffer)).toBe(true); await d.ctx.close();
});
test('khách mở đường link không đăng nhập: xem, thả tim, nhắn, góp ảnh; không sửa xóa; thu hồi là mất quyền', async ({ browser }) => {
  const d = await device(browser), p = d.page; await login(p, 'ba'); await expect.poll(async () => !!(await at(p, albumId)), { timeout: 15_000 }).toBe(true);
  await p.goto(`/#/album/${albumId}`); await p.getByRole('button', { name: 'Chia sẻ', exact: true }).click(); await p.getByLabel(/Gửi cho ai/).fill('Ông bà'); for (const t of [/Cho gửi lời nhắn/, /Cho người thân góp thêm ảnh/]) await p.getByRole('switch', { name: t }).click(); await p.getByRole('button', { name: 'Tạo đường link' }).click(); await p.getByRole('button', { name: 'Mở quyền xem' }).click(); await expect(p.getByText('Đường link đã tạo')).toBeVisible();
  const token = (await admin.from('share_links').select('token').eq('label', 'Ông bà').single()).data!.token, url = `/#/s/${token}`;
  const g = await device(browser, PHONE), v = g.page; const seen: string[] = []; v.on('response', async (r) => { if (r.url().includes('/functions/v1/share')) seen.push(await r.text().catch(() => '')); });
  await v.goto(url); await expect(v.locator('h1')).toHaveText('Hai thiết bị', { timeout: 15_000 }); await expect(v.getByText(/5 ảnh/)).toBeVisible(); for (const x of ['Thêm ảnh', 'Sửa thông tin album', 'Thiết kế trong Studio', 'Xóa']) await expect(v.getByRole('button', { name: x })).toHaveCount(0);
  await v.getByRole('radio', { name: 'Thư viện' }).click(); await expect.poll(() => v.locator('[data-photo] img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100); await v.locator('[data-photo]').first().click(); await v.getByRole('button', { name: 'Thả tim' }).click(); await expect(v.getByRole('button', { name: 'Tải ảnh' })).toHaveCount(0); await v.getByRole('button', { name: 'Đóng' }).click();
  await v.getByLabel('Tên của bạn').fill('Bà Nội'); await v.getByLabel('Lời nhắn').fill('Nhớ cháu quá'); await v.getByRole('button', { name: 'Gửi lời nhắn' }).click(); await expect(v.getByText('Nhớ cháu quá')).toBeVisible();
  await v.getByRole('button', { name: 'Góp ảnh' }).click(); await v.getByLabel('Chọn ảnh').setInputFiles(await jpegs(v, [{ name: 'ba-chup.jpg', hue: 777, ex: { date: '2024:01:20 08:00:00' } }])); await expect(v.getByText(/Đã gửi 1 ảnh/)).toBeVisible();
  expect(seen.join()).not.toMatch(/"lat"|"lng"|file_name|HONOR|TEST-CAM|birth_date/); expect(await v.evaluate(() => indexedDB.databases().then((x) => x.map((y) => y.name)))).not.toContain('x');
  await p.reload(); await p.goto('/#/ca-nhan/cho-duyet'); await p.getByRole('button', { name: 'Duyệt' }).click(); await expect(p.getByText(/Đã thêm ảnh/)).toBeVisible({ timeout: 15_000 }); await expect.poll(async () => (await rows<{ albumId: string }>(p, 'albumPhotos')).filter((x) => x.albumId === albumId).length).toBe(6);
  await v.getByRole('button', { name: 'Trình chiếu' }).click(); await expect(v.getByText('1/5')).toBeVisible(); await v.keyboard.press('Escape');
  await p.goto('/#/ca-nhan/chia-se'); await p.getByRole('button', { name: 'Thu hồi' }).first().click(); await p.locator('dialog').getByRole('button', { name: 'Thu hồi' }).click(); await expect(p.getByText('Đã thu hồi đường link')).toBeVisible(); await v.reload(); await expect(v.getByText('Không mở được album')).toBeVisible();
  await d.ctx.close(); await g.ctx.close();
});
test('mã PIN và ghép TV điều khiển bằng điện thoại', async ({ browser }) => {
  const d = await device(browser, PHONE), p = d.page; await login(p, 'ba'); await expect.poll(async () => (await at(p, albumId))?.privacy, { timeout: 15_000 }).toBe('link');
  const t = await device(browser, { viewport: { width: 1920, height: 1080 } }); await t.page.goto('/#/tv'); const code = (await t.page.locator('p.tabular-nums').textContent({ timeout: 15_000 }))!.replace(/\D/g, '');
  await p.goto('/#/ca-nhan/tv'); await p.getByLabel('Mã 6 số').fill(code); await p.getByLabel('Hai thiết bị').check(); await p.getByRole('button', { name: 'Ghép với TV' }).click(); await expect(p.getByText('Đã nối với TV')).toBeVisible({ timeout: 15_000 }); await expect(t.page.getByText('1/6')).toBeVisible({ timeout: 15_000 });
  await p.getByRole('button', { name: 'Phát hoặc tạm dừng' }).click(); const pos = async () => Number((await t.page.getByText(/^\d+\/6$/).textContent())!.split('/')[0]); const a = await pos(); await p.getByRole('button', { name: 'Ảnh sau' }).click(); await expect.poll(pos).toBe((a % 6) + 1); await t.ctx.close();
  await p.goto(`/#/album/${albumId}`); await p.getByRole('button', { name: 'Chia sẻ', exact: true }).click(); await p.getByLabel(/Gửi cho ai/).fill('Có PIN'); await p.getByLabel(/Mã PIN/).fill('135790'); await p.getByRole('button', { name: 'Tạo đường link' }).click(); await expect(p.getByText('Có PIN', { exact: true })).toBeVisible();
  const token = (await admin.from('share_links').select('token').eq('label', 'Có PIN').single()).data!.token, g = await device(browser); await g.page.goto(`/#/s/${token}`); await g.page.getByLabel('Mã PIN').fill('000000'); await g.page.getByRole('button', { name: 'Mở album' }).click(); await expect(g.page.getByText('Mã PIN chưa đúng.')).toBeVisible(); await g.page.getByLabel('Mã PIN').fill('135790'); await g.page.getByRole('button', { name: 'Mở album' }).click(); await expect(g.page.locator('h1')).toHaveText('Hai thiết bị'); await g.ctx.close(); await d.ctx.close();
});
test('thành viên gia đình chỉ xem được phần được mời; bị gỡ quyền thì bản trên máy cũng mất', async ({ browser }) => {
  const d = await device(browser), p = d.page; await login(p, 'ba'); await expect.poll(async () => !!(await at(p, albumId)), { timeout: 15_000 }).toBe(true); const kin = await newAlbum(p, 'Rất riêng tư'); await idle(p);
  await p.goto('/#/ca-nhan/gia-dinh'); await p.getByLabel('Mời bằng email').fill(mail('ong')); await p.getByRole('button', { name: 'Mời' }).click(); await expect(p.getByText(/Đã mời, chỉ xem/)).toBeVisible();
  const o = await device(browser), v = o.page; await login(v, 'ong'); await expect.poll(async () => (await rows<{ id: string }>(v, 'albums')).map((a) => a.id), { timeout: 15_000 }).toEqual([albumId]); expect(kin).toBeTruthy(); await expect(v.getByRole('button', { name: 'Thêm ảnh' })).toHaveCount(0); await v.goto('/#/them'); await expect(v.getByText('Không có trang này')).toBeVisible();
  await edit(p, albumId, 'Tên album', 'Đổi tên'); await expect.poll(async () => (await at(v, albumId))?.title, { timeout: 15_000 }).toBe('Đổi tên');
  await p.goto(`/#/album/${albumId}`); await p.getByRole('button', { name: 'Sửa thông tin album' }).click(); await p.getByLabel('Ai được xem').selectOption('private'); await p.getByRole('button', { name: 'Lưu album' }).click(); await expect.poll(async () => [(await rows(v, 'albums')).length, (await rows(v, 'photos')).length], { timeout: 15_000 }).toEqual([0, 0]);
  await d.ctx.close(); await o.ctx.close();
});
