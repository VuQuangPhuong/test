import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { device, jpegs, rows, SB } from './fixtures';
import { HEIC } from './heic';
test.skip(!SB.url || !SB.anon || !SB.service, 'Cần Supabase chạy thật');

test('Sync Agent: quét, bỏ trùng và file hỏng, theo dõi thư mục, web bổ sung bản xem HEIC, không đụng file gốc', async ({ browser, page }) => {
  const admin = createClient(SB.url!, SB.service!, { auth: { persistSession: false } }), email = `agent-${Date.now()}@vtp.test`, password = 'Mat-khau-12345';
  await admin.from('families').delete().neq('id', '00000000-0000-0000-0000-000000000000'); await admin.auth.admin.createUser({ email, password, email_confirm: true });
  const c = createClient(SB.url!, SB.anon!, { auth: { persistSession: false } }); await c.auth.signInWithPassword({ email, password }); expect((await c.rpc('create_family', { family_name: 'x', my_name: 'Ba' })).error).toBeNull();
  await page.goto('/'); const [a, b, d2, e3] = await jpegs(page, [{ name: 'a.jpg', ex: { date: '2025:02:20 07:00:00' } }, { name: 'IMG_20240810_181500.jpg', hue: 77 }, { name: 'sau.jpg', hue: 200, ex: { date: '2025:02:21 07:00:00' } }, { name: 'nua.jpg', hue: 310, ex: { date: '2025:02:22 07:00:00' } }]);
  const lib = mkdtempSync(join(tmpdir(), 'vtp-lib-')), sub = join(lib, 'Đà Lạt'); mkdirSync(sub); const files: [string, Buffer][] = [[join(sub, 'a.jpg'), a!.buffer], [join(sub, 'x.heic'), Buffer.from(HEIC, 'base64')], [join(lib, b!.name), b!.buffer], [join(lib, 'copy.jpg'), b!.buffer], [join(lib, 'hong.jpg'), Buffer.from('abc')]]; files.forEach(([f, x]) => writeFileSync(f, x));
  const env = { ...process.env, VTP_SYNC_HOME: mkdtempSync(join(tmpdir(), 'vtp-cfg-')), VTP_URL: SB.url!, VTP_KEY: SB.anon!, VTP_EMAIL: email, VTP_PASSWORD: password }, run = async (...x: string[]) => (await promisify(execFile)('node', ['tools/sync-agent/agent.mjs', ...x], { env })).stdout;
  await run('login'); await run('add', lib); expect(await run('once')).toContain('Ảnh mới 3, đã có 1, lỗi 0'); expect(await run('once')).toBe(''); expect(readFileSync(join(env.VTP_SYNC_HOME, 'config.json'), 'utf8')).not.toContain(password);
  const w = spawn('node', ['tools/sync-agent/agent.mjs', 'run'], { env }); try { await new Promise((r) => setTimeout(r, 1500)); writeFileSync(join(sub, 'sau.jpg'), d2!.buffer); await expect.poll(async () => (await c.from('photos').select('id')).data!.length, { timeout: 25_000 }).toBe(4); } finally { w.kill(); }
  const { data } = await c.from('photos').select('taken_at,taken_source,mime,variants').order('taken_at'); expect(data!.map((x) => [x.taken_at, x.taken_source])).toEqual([['2024-08-10T18:15:00', 'filename'], ['2024-08-10T18:20:00', 'exif'], ['2025-02-20T07:00:00', 'exif'], ['2025-02-21T07:00:00', 'exif']]); expect((await c.from('album_photos').select('id')).data).toHaveLength(4);
  // Tự tạo album theo thư mục, chọn mẫu du lịch, và nhớ album dù đã đổi tên
  const al = (await c.from('albums').select('id,title,template_id,privacy,tags')).data!, dl = al.find((x) => x.title === 'Đà Lạt')!; expect(al).toHaveLength(2); expect(dl).toMatchObject({ privacy: 'private', tags: ['du lịch'] }); expect(['lets-travel', 'adventure', 'summer', 'noi-da-qua', 'passport']).toContain(dl.template_id);
  await c.from('albums').update({ title: 'Tên mới' }).eq('id', dl.id); writeFileSync(join(sub, 'nua.jpg'), e3!.buffer); await new Promise((r) => setTimeout(r, 2700)); expect(await run('once')).toContain('Ảnh mới 1'); expect((await c.from('albums').select('id')).data).toHaveLength(2); expect((await c.from('album_photos').select('id').eq('album_id', dl.id)).data).toHaveLength(4);
  const v = await device(browser), p = v.page; await p.goto('/'); await p.getByRole('button', { name: 'Đăng nhập vào gia đình' }).click(); await p.getByLabel('Email').fill(email); await p.getByLabel('Mật khẩu').fill(password); await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect.poll(async () => (await rows<{ mime: string; variants: string[] }>(p, 'photos')).find((x) => x.mime === 'image/heic')?.variants, { timeout: 20_000 }).toContain('thumb'); files.forEach(([f, x]) => expect(readFileSync(f).equals(x)).toBe(true)); await v.ctx.close();
});
