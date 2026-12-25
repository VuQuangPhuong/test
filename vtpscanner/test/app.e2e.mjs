// Kiểm thử toàn luồng trên Chromium giả lập điện thoại, máy ảnh phát ảnh công văn chụp nghiêng.
// Cần: playwright, ffmpeg, pdfinfo/pdftoppm (poppler). Ảnh màn hình nằm trong out/shots.
// BROWSER=webkit: chạy trên nhân của Safari/iPhone; không có máy ảnh giả nên đi đường dự phòng "Máy ảnh của điện thoại".
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { chromium, webkit, photo, SHOTS } from './fixtures.mjs'
import { serve } from './serve.mjs'

const WK = process.env.BROWSER === 'webkit'
const OUT = 'out/shots'
mkdirSync(OUT, { recursive: true })
const { url, close } = await serve()
const pre = await chromium.launch(), mk = await pre.newPage()
const cam = await photo(mk, { w: 1080, h: 1920, desk: 'wood', corners: [[190, 330], [900, 290], [960, 1470], [130, 1420]] })
const jpgs = []
for (const s of SHOTS.slice(1, 4)) { const f = `${OUT}/../src${jpgs.length}.jpg`; writeFileSync(f, (await photo(mk, s)).jpg); jpgs.push(f) }
await mk.setViewportSize({ width: 1200, height: 800 })
await mk.setContent('<body style="margin:0;background:linear-gradient(100deg,#eee,#c9c9c4)"><svg width="1200" height="800"><path d="M330 470c60-190 120-190 90-20s80 60 120-50 40 110 100 60 60-120 90-20 90 30 140-30" fill="none" stroke="#2a3f9a" stroke-width="9" stroke-linecap="round"/></svg>')
await mk.screenshot({ path: `${OUT}/../sign.jpg`, type: 'jpeg' })
await pre.close()
writeFileSync('out/cam.jpg', cam.jpg)
if (!WK) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', 'out/cam.jpg', '-t', '1', '-r', '10', '-pix_fmt', 'yuv420p', 'out/cam.y4m'])

const browser = WK ? await webkit.launch() : await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=out/cam.y4m'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'vi-VN', acceptDownloads: true, permissions: WK ? [] : ['camera'] })
const p = await ctx.newPage()
p.setDefaultTimeout(15000)
const errors = []
p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
let n = 0
const shot = (name) => p.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` })
const btn = (name, exact = true) => p.locator('.screen:visible, .sheet').getByRole('button', { name, exact }).last()
const idle = () => p.waitForFunction(() => !document.querySelector('.blocker'))
const step = async (name, fn) => { const t = Date.now(); try { await fn(); console.log(`đạt  ${name} (${Date.now() - t} ms)`) } catch (e) { await shot('LOI'); console.log(`HỎNG ${name}\n`, e, errors, await p.evaluate(() => [...document.body.children].map((x) => x.className + (x.hidden ? ' ẩn' : '')))); await browser.close(); close(); process.exit(1) } }

await p.goto(url)
await step('màn hình trống', async () => { await p.getByText('Đặt giấy lên mặt bàn').waitFor(); await shot('trong') })
const phoneCamera = async (files) => {
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn('Chụp bằng Máy ảnh của điện thoại').click()])
  await fc.setFiles(files); await p.locator('.cam-last.has').waitFor(); await idle()
}
if (WK) await step('không có máy ảnh trong app thì dùng Máy ảnh của điện thoại', async () => {
  await btn('Quét tài liệu').click(); await shot('may-anh-du-phong'); await phoneCamera('out/cam.jpg'); await phoneCamera('out/cam.jpg')
  await btn('Xong').click(); await p.locator('.page img[src]').nth(1).waitFor()
})
else await step('tự chụp khi giấy đứng yên, không chụp lặp cùng một trang', async () => {
  await btn('Quét tài liệu').click()
  await p.waitForFunction(() => document.querySelector('.cam-overlay polygon').getAttribute('points'))
  await shot('may-anh')
  await p.getByText('Đã chụp. Đặt trang tiếp theo.').waitFor()
  await p.waitForTimeout(2500)
  assert.equal(await p.locator('.badge').textContent(), '1')
  const scan = await p.locator('video').getAttribute('data-scan'); console.log('     dò mép', scan); assert.ok(parseInt(scan) >= 9, scan) // máy ảnh giả phát 10 hình/giây
})
if (!WK) await step('chụp tay thêm một trang', async () => {
  await btn('Chụp').click(); await p.waitForFunction(() => document.querySelector('.badge').textContent === '2')
  await btn('Xong').click(); await p.locator('.page img[src]').nth(1).waitFor(); assert.equal(await p.locator('.page[data-id]').count(), 2)
})
await step('thêm 3 ảnh từ máy', async () => {
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn('Lấy từ ảnh').click()])
  await fc.setFiles(jpgs); await p.waitForFunction(() => document.querySelectorAll('.page[data-id] img[src]').length === 5); await idle(); await shot('tai-lieu')
})
const order = () => p.locator('.page[data-id]').evaluateAll((l) => l.map((x) => x.dataset.id))
await step('giữ và kéo trang 1 xuống sau trang 2', async () => {
  const before = await order(), a = await p.locator('.page[data-id]').nth(0).boundingBox(), b = await p.locator('.page[data-id]').nth(1).boundingBox()
  await p.mouse.move(a.x + 60, a.y + 80); await p.mouse.down(); await p.waitForTimeout(400)
  await p.mouse.move(b.x + 50, b.y + 80, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(200)
  assert.deepEqual(await order(), [before[1], before[0], ...before.slice(2)])
})
const paper = () => p.locator('.paper').boundingBox()
await step('xoay phải, hoàn tác', async () => {
  await p.locator('.page[data-id] button').nth(2).click(); await p.locator('.sheet-canvas canvas').waitFor(); await idle()
  const a = await paper(); assert.ok(a.height > a.width)
  await shot('sua-trang')
  await btn('Xoay phải').click(); await p.waitForFunction(() => { const c = document.querySelector('.sheet-canvas canvas'); return c.width > c.height })
  await btn('Hoàn tác').click(); await p.waitForFunction(() => { const c = document.querySelector('.sheet-canvas canvas'); return c.width < c.height })
})
await step('đổi màu đen trắng', async () => {
  await btn('Màu').click(); await btn('Đen trắng').click()
  await p.waitForFunction(() => { const c = document.querySelector('.sheet-canvas canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 8 && d[i] < 247) return false; return true })
  await shot('den-trang'); await btn('Làm rõ').click(); await btn('Màu').click()
})
await step('cắt khung chữ nhật 4:3 ngang', async () => {
  await btn('Cắt').first().click(); await p.locator('.crop-box canvas').waitFor(); await idle(); await shot('cat-4-goc')
  const c = await p.locator('.corner.c0').boundingBox()
  await p.mouse.move(c.x + 24, c.y + 24); await p.mouse.down(); await p.mouse.move(c.x + 70, c.y + 60, { steps: 4 }); await shot('kinh-lup'); await p.mouse.up()
  await btn('Tìm mép giấy').click(); await idle()
  await btn('Khung chữ nhật').click(); await btn('4:3').click(); await btn('4:3').click(); await shot('cat-ty-le')
  await p.locator('.bar .btn.primary:visible').click()
  await p.waitForFunction(() => { const c = document.querySelector('.sheet-canvas canvas'); return Math.abs(c.width / c.height - 4 / 3) < 0.01 })
  await btn('Hoàn tác').click(); await p.waitForFunction(() => { const c = document.querySelector('.sheet-canvas canvas'); return c.width < c.height })
})
await step('ký tay và đặt lên trang', async () => {
  await btn('Chữ ký').click(); await btn('Ký tay').click(); await p.locator('.pad').waitFor()
  const b = await p.locator('.pad').boundingBox()
  for (const s of [[[60, 200], [90, 90], [120, 190], [150, 120], [175, 185]], [[185, 170], [220, 130], [235, 185], [270, 150], [310, 160]]]) {
    await p.mouse.move(b.x + s[0][0], b.y + s[0][1]); await p.mouse.down(); for (const q of s) await p.mouse.move(b.x + q[0], b.y + q[1], { steps: 9 }); await p.mouse.up()
  }
  await shot('ky-tay'); await btn('Lưu').click()
  await p.locator('.mark.on img').waitFor()
  const m = await p.locator('.mark').boundingBox()
  await p.mouse.move(m.x + m.width / 2, m.y + m.height / 2); await p.mouse.down(); await p.mouse.move(m.x + m.width / 2 - 60, m.y + m.height / 2 - 25, { steps: 5 }); await p.mouse.up()
  await p.waitForTimeout(500)
  const m2 = await p.locator('.mark').boundingBox(); assert.ok(Math.abs(m2.x - (m.x - 60)) < 3, `chữ ký dời ${m2.x - m.x}`)
  const s = await p.locator('.mark-size').boundingBox()
  await p.mouse.move(s.x + 15, s.y + 15); await p.mouse.down(); await p.mouse.move(s.x + 45, s.y + 28, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(500)
  assert.ok((await p.locator('.mark').boundingBox()).width > m2.width * 1.2)
  await shot('dat-chu-ky')
  await btn('Xong').click(); await p.locator('.pages').waitFor(); await idle()
})
await step('quét chữ ký từ ảnh giấy, tách nền', async () => {
  await p.locator('.page[data-id] button').nth(0).click(); await idle(); await btn('Chữ ký').click(); await btn('Quét từ giấy').click()
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn('Lấy từ ảnh trong máy').click()])
  await fc.setFiles('out/sign.jpg'); await p.locator('.crop-box canvas').waitFor(); await idle(); await shot('khoanh-chu-ky')
  await p.locator('.bar .btn.primary:visible').click(); await p.locator('.sign-preview img[src]').waitFor(); await idle(); await shot('tach-nen')
  const alpha = await p.locator('.sign-preview img').evaluate((i) => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let on = 0, off = 0; for (let k = 3; k < d.length; k += 4) d[k] > 200 ? on++ : d[k] < 10 && off++; return [on / (d.length / 4), off / (d.length / 4)] })
  assert.ok(alpha[0] > 0.02 && alpha[1] > 0.7, String(alpha))
  await btn('Lưu').click(); await p.locator('.mark.on img').waitFor(); await btn('Xong').click(); await p.locator('.pages').waitFor(); await idle()
})
await step('ghép 2 trang vào 1 trang A4', async () => {
  await btn('Chọn').click(); await p.locator('.page[data-id] button').nth(3).click(); await p.locator('.page[data-id] button').nth(4).click(); await btn('Ghép vào 1 trang').click(); await shot('bo-cuc')
  await btn('2 ảnh trên dưới').click(); await p.waitForFunction(() => document.querySelectorAll('.page[data-id]').length === 6); await idle(); await shot('da-ghep')
})
await step('đổi tên', async () => { await p.locator('.doc-title').click(); await p.getByRole('textbox').fill('Biên bản nghiệm thu 22 kV'); await btn('Lưu').click(); await p.getByText('Biên bản nghiệm thu 22 kV').first().waitFor() })
let pdf
await step('xuất PDF có mật khẩu', async () => {
  await btn('Xuất / Gửi').click(); await p.locator('#x-lock').check(); await btn('Lưu vào máy').click(); await p.getByText('Mật khẩu cần ít nhất 4 ký tự.').waitFor()
  await p.locator('#x-pass').fill('Matkhau@2026'); await shot('xuat')
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), btn('Lưu vào máy').click()])
  assert.equal(d.suggestedFilename(), 'Biên bản nghiệm thu 22 kV.pdf'); pdf = 'out/khoa.pdf'; await d.saveAs(pdf); await idle()
})
await step('PDF: đúng mật khẩu mới mở, đủ 6 trang A4, AES-256', async () => {
  assert.notEqual(spawnSync('pdfinfo', [pdf]).status, 0); assert.notEqual(spawnSync('pdfinfo', ['-upw', 'sai', pdf]).status, 0)
  const info = execFileSync('pdfinfo', ['-upw', 'Matkhau@2026', pdf]).toString()
  assert.match(info, /Pages:\s+6/); assert.match(info, /AES-256/); assert.match(info, /595\.\d+ x 841\.\d+/); assert.match(info, /Title:\s+Biên bản nghiệm thu 22 kV/)
  execFileSync('pdftoppm', ['-upw', 'Matkhau@2026', '-r', '60', '-png', pdf, 'out/pdf'])
  console.log('     dung lượng', (readFileSync(pdf).length / 1e6).toFixed(2), 'MB')
})
await step('xuất JPG từng trang', async () => {
  await btn('JPG').click(); const got = []; p.on('download', (d) => got.push(d.suggestedFilename())); await btn('Lưu vào máy').click()
  for (let i = 0; i < 100 && got.length < 6; i++) await p.waitForTimeout(200)
  assert.deepEqual(got.sort(), [1, 2, 3, 4, 5, 6].map((i) => `Biên bản nghiệm thu 22 kV-0${i}.jpg`)); await btn('PDF').click(); await idle(); await btn('Đóng').click()
})
await step('ghép hai tài liệu, tìm không dấu, xoá', async () => {
  await btn('Quay lại').click(); await btn('Quét tài liệu').click(); WK ? await phoneCamera('out/cam.jpg') : await p.getByText('Đã chụp. Đặt trang tiếp theo.').waitFor(); await btn('Xong').click(); await p.locator('.pages .page[data-id]').waitFor(); await btn('Quay lại').click()
  await p.locator('.doc').nth(1).waitFor(); await btn('Chọn').click(); for (const i of [0, 1]) await p.locator('.doc-open').nth(i).click()
  await btn('Ghép thành một').click(); await btn('Ghép').click(); await p.getByText('Đã ghép 7 trang').waitFor(); assert.equal(await p.locator('.doc').count(), 3); await p.waitForTimeout(400); await shot('danh-sach')
  await p.getByRole('searchbox').fill('nghiem thu'); await p.waitForFunction(() => document.querySelectorAll('.doc').length === 2); await p.getByRole('searchbox').fill('')
  await p.locator('.doc-more').first().click(); await shot('tuy-chon'); await btn('Xoá').click(); await btn('Xoá').click(); await p.waitForFunction(() => document.querySelectorAll('.doc').length === 2)
})
await step('mở lại không cần mạng, dữ liệu còn', async () => {
  if (!WK) { await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(800); await ctx.setOffline(true) } await p.reload(); await p.locator('.doc').nth(1).waitFor(); await p.locator('.doc-open').first().click(); await p.locator('.page[data-id] button').first().click(); await p.locator('.sheet-canvas canvas').waitFor(); await ctx.setOffline(false)
})
await step('nút quay lại của trình duyệt', async () => { await idle(); await p.goBack(); await p.locator('.pages:visible').waitFor(); await p.goBack(); await p.locator('.docs:visible').waitFor() })
await step('giao diện tối và máy bảng', async () => {
  await p.emulateMedia({ colorScheme: 'dark' }); await shot('toi'); await p.emulateMedia({ colorScheme: 'light' })
  await p.setViewportSize({ width: 1024, height: 768 }); await shot('may-bang'); await p.setViewportSize({ width: 390, height: 844 })
})
await step('không có lỗi trong console', async () => assert.deepEqual(errors, []))
await browser.close(); close()
