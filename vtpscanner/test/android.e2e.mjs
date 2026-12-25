// Chạy bản debug thật trên máy ảo/điện thoại Android đang nối adb: máy ảnh, lưu Download, email, chia sẻ, nút Back.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { _android } = createRequire(import.meta.url)('playwright')
const PKG = 'vn.vtp.scanner', OUT = 'out/android'
mkdirSync(OUT, { recursive: true })
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 })
const sh = (c) => adb('shell', c).toString()
let n = 0
const shot = (name) => writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (what, fn, ms = 40000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Quá giờ: ' + what); await wait(500) } }
const focus = () => sh('dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity" | head -1')

adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk')
sh(`pm grant ${PKG} android.permission.CAMERA`)
sh('rm -rf /sdcard/Download/VTPScanner')
adb('logcat', '-c')
const [device] = await _android.devices()
let p
const btn = (name) => p.locator('.screen:visible, .sheet').getByRole('button', { name, exact: true }).last()
const idle = () => p.waitForFunction(() => !document.querySelector('.blocker'))
const steps = [
  ['mở ứng dụng', async () => {
    sh(`am start -W -n ${PKG}/.MainActivity`)
    p = await (await device.webView({ pkg: PKG }, { timeout: 60000 })).page()
    p.setDefaultTimeout(40000)
    await p.getByText('Đặt giấy lên mặt bàn').waitFor(); await wait(1500); shot('mo-app')
    console.log('     ', await p.evaluate(() => navigator.userAgent.match(/Chrome\/[\d.]+/)[0]), await p.evaluate(() => getComputedStyle(document.querySelector('.screen')).padding))
  }],
  ['máy ảnh trong app hoạt động', async () => {
    await btn('Quét tài liệu').click()
    const size = await until('khung hình máy ảnh', () => p.evaluate(() => { const v = document.querySelector('video'); return v?.videoWidth && !v.paused && `${v.videoWidth}x${v.videoHeight}` }))
    console.log('      khung hình', size); await wait(2500); shot('may-anh'); 
    for (let i = 0; i < 8; i++) { i || console.log('      lần dò đầu', await p.locator('video').getAttribute('data-first'), 'ms'); console.log('      dò mép', await p.locator('video').getAttribute('data-scan'), '|', await p.locator('.cam-hint').textContent()); await wait(1000) }
    console.log('      đo', JSON.stringify(await p.evaluate(async () => {
      const v = document.querySelector('video'), out = { rvfc: 'requestVideoFrameCallback' in v, still: 'ImageCapture' in window, cores: navigator.hardwareConcurrency }
      const med = async (fn) => { const t = []; for (let i = 0; i < 12; i++) { const a = performance.now(); await fn(); t.push(performance.now() - a) } return +t.sort((x, y) => x - y)[6].toFixed(1) }
      const race = (pr) => Promise.race([pr, new Promise((r) => setTimeout(() => r('QUÁ GIỜ'), 12000))])
      let n = 0; const t0 = performance.now(); if (out.rvfc) await new Promise((r) => { const f = () => { n++; performance.now() - t0 > 2000 ? r() : v.requestVideoFrameCallback(f) }; v.requestVideoFrameCallback(f); setTimeout(r, 4000) })
      out.khungHìnhMỗiGiây = +(n / ((performance.now() - t0) / 1000)).toFixed(1)
      for (const cpu of [false, true]) {
        const c = document.createElement('canvas'); c.width = 240; c.height = 320; const g = c.getContext('2d', { alpha: false, willReadFrequently: cpu })
        out['vẽ+đọc cpu=' + cpu] = await race(med(() => { g.drawImage(v, 0, 0, 240, 320); g.getImageData(0, 0, 240, 320) }))
        out['vẽ+bitmap cpu=' + cpu] = await race(med(async () => { g.drawImage(v, 0, 0, 240, 320); (await createImageBitmap(c)).close() }))
      }
      out['bitmap trực tiếp'] = await race(med(async () => { (await createImageBitmap(v, { resizeWidth: 240, resizeHeight: 320, resizeQuality: 'low' })).close() }))
      return out
    })))
    const before = Number((await p.locator('.badge').textContent()) || 0)
    await until('nút chụp sẵn sàng', () => btn('Chụp').isEnabled()); await btn('Chụp').click()
    await p.waitForFunction((b) => Number(document.querySelector('.badge').textContent) > b, before)
    await btn('Xong').click(); await p.locator('.pages .page img[src]').first().waitFor(); await idle(); await wait(1500); shot('tai-lieu')
    // Trang không được trắng trơn: mở trang, xem ảnh gốc lẫn khung cắt
    await p.locator('.page[data-id] button').first().click(); await p.locator('.sheet-canvas canvas').waitFor(); await idle()
    await btn('Màu').click(); await btn('Ảnh gốc').click(); await wait(2500); shot('anh-goc')
    const spread = await p.evaluate(() => { const c = document.querySelector('.sheet-canvas canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]) } return [c.width, c.height, lo, hi] })
    console.log('      trang', spread.join(' '))
    await btn('Cắt').click(); await p.locator('.crop-box canvas').waitFor(); await idle(); await wait(3000); shot('khung-cat')
    await btn('Bỏ qua thay đổi').click(); await btn('Hoàn tác').click(); await wait(800); await btn('Màu').click(); await btn('Xong').click(); await p.locator('.pages:visible').waitFor(); await idle()
    assert.ok(spread[3] - spread[2] > 60, 'trang chụp ra trắng trơn')
  }],
  ['lưu PDF có mật khẩu vào Download', async () => {
    await btn('Xuất / Gửi').click(); await p.locator('#x-name').fill('Biên bản 22 kV'); await p.locator('#x-lock').check(); await p.locator('#x-pass').fill('Matkhau@2026')
    await btn('Lưu vào máy').click(); await p.getByText('Đã lưu Download/VTPScanner/').waitFor(); await idle(); shot('da-luu')
    const list = sh('ls /sdcard/Download/VTPScanner'); console.log('      ' + list.trim()); assert.match(list, /Biên bản 22 kV\.pdf/)
    adb('pull', '/sdcard/Download/VTPScanner/Biên bản 22 kV.pdf', `${OUT}/khoa.pdf`)
    assert.match(execFileSync('pdfinfo', ['-upw', 'Matkhau@2026', `${OUT}/khoa.pdf`]).toString(), /AES-256/)
  }],
  ['chia sẻ mở bảng chọn ứng dụng', async () => {
    await btn('Chia sẻ').click(); await until('bảng chia sẻ', () => /chooser|resolver/i.test(focus())); await wait(4000); shot('chia-se')
    sh('input keyevent 4'); await until('quay lại app', () => focus().includes(PKG)); await idle()
  }],
  ['gửi email mở ứng dụng mail kèm file', async () => {
    console.log('      có mailto:', sh('cmd package query-activities --brief -a android.intent.action.SENDTO -d mailto:a@example.com').replace(/\s+/g, ' '))
    await btn('Gửi email').click(); await until('ứng dụng mail', () => !focus().includes(PKG)); await wait(4000); shot('email')
    const now = focus().trim(); console.log('      ' + now)
    assert.match(now, /mail|gm\b|\.gm\//i)
    for (let i = 0; i < 4 && !focus().includes(PKG); i++) { sh('input keyevent 4'); await wait(1200) }
    if (!focus().includes(PKG)) sh(`am start -n ${PKG}/.MainActivity`)
    await idle()
  }],
  ['nút Back của Android đóng từng lớp', async () => {
    await p.locator('.sheet').waitFor(); sh('input keyevent 4'); await p.locator('.sheet').waitFor({ state: 'detached' })
    sh('input keyevent 4'); await p.locator('.docs:visible').waitFor(); await wait(500); shot('danh-sach')
  }],
  ['tắt hẳn rồi mở lại, dữ liệu còn', async () => {
    sh(`am force-stop ${PKG}`); await wait(1000); sh(`am start -W -n ${PKG}/.MainActivity`)
    p = await (await device.webView({ pkg: PKG }, { timeout: 60000 })).page(); await p.locator('.doc').first().waitFor({ timeout: 40000 })
    await p.waitForFunction(() => { const i = document.querySelector('.stack img'); return i?.complete && i.naturalWidth > 100 }); await wait(4000); shot('mo-lai')
  }],
]
let failed = 0
for (const [name, fn] of steps) {
  try { await fn(); console.log('đạt ', name) } catch (e) { failed++; console.log('HỎNG', name, '\n', e.message?.slice(0, 900)); try { shot('LOI') } catch {} if (!p) break }
}
writeFileSync(`${OUT}/logcat.txt`, adb('logcat', '-d'))
console.log(sh('logcat -d | grep -E "Capacitor/Console|AndroidRuntime" | grep -E " E " | tail -15'))
await device.close()
process.exit(failed ? 1 : 0)
