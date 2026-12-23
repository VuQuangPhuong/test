// Độ chính xác dò mép giấy trên ảnh giả lập, chạy qua đúng worker của ứng dụng.
import { chromium, photo, SHOTS } from './fixtures.mjs'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { serve } from './serve.mjs'
const { url, close } = await serve()
const browser = await chromium.launch()
const maker = await browser.newPage(), app = await browser.newPage()
await app.goto(url + 'test-hook.html')
await app.waitForFunction(() => window.vtp)
let fail = 0
for (const s of SHOTS) {
  const { jpg, corners } = await photo(maker, s)
  const hit = await app.evaluate(async (b64) => {
    const blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob()
    const img = await vtp.loadImage(blob)
    const t = performance.now()
    const r = await vtp.detectCorners(img, img.naturalWidth, img.naturalHeight)
    return { r: r && vtp.orderQuad(r.corners), ms: performance.now() - t }
  }, jpg.toString('base64'))
  const truth = await app.evaluate((c) => vtp.orderQuad(c), corners)
  const err = hit.r ? Math.max(...hit.r.map((p, i) => Math.hypot(p.x - truth[i].x, p.y - truth[i].y))) : 1
  const ok = err < 0.006
  if (!ok) fail++
  console.log(`${ok ? 'đạt ' : 'HỎNG'} ${s.name}: ${hit.r ? `lệch góc lớn nhất ${(err * 100).toFixed(2)}%` : 'không thấy giấy'} · ${hit.ms.toFixed(0)} ms`)
}
// Ảnh thật để xem bằng mắt: node test/detect.e2e.mjs <thư mục ảnh> <thư mục ra>
const [dir, out] = process.argv.slice(2)
if (dir) for (const f of readdirSync(dir)) {
  const b64 = readFileSync(`${dir}/${f}`).toString('base64')
  const res = await app.evaluate(async (b) => {
    const blob = await (await fetch('data:image/jpeg;base64,' + b)).blob(), img = await vtp.loadImage(blob)
    const r = await vtp.detectCorners(img, img.naturalWidth, img.naturalHeight)
    const c = vtp.drawScaled(img, img.naturalWidth, img.naturalHeight, 420), g = c.getContext('2d')
    if (r) { g.strokeStyle = '#f0f'; g.lineWidth = 4; g.beginPath(); vtp.orderQuad(r.corners).forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x * c.width, p.y * c.height)); g.closePath(); g.stroke() }
    const page = { corners: r ? vtp.orderQuad(r.corners) : vtp.FULL, mode: 'quad', ratio: 'auto', turns: 0, filter: 'enhance', brightness: 0, contrast: 0, marks: [] }
    const e = await vtp.renderPage(page, blob, 420), w = await vtp.renderPage({ ...page, filter: 'bw' }, blob, 1200)
    const o = vtp.makeCanvas(1200, 430), k = o.getContext('2d'); k.fillStyle = '#888'; k.fillRect(0, 0, 1200, 430); k.drawImage(c, 0, 0); k.drawImage(e, 425, 0); k.drawImage(w, 850, 0, 420 * w.width / Math.max(w.width, w.height), 420 * w.height / Math.max(w.width, w.height))
    return { url: o.toDataURL('image/jpeg', 0.85), score: r?.score }
  }, b64)
  writeFileSync(`${out}/${f}`, Buffer.from(res.url.split(',')[1], 'base64'))
  console.log(f, res.score?.toFixed(2) ?? 'không thấy')
}
await browser.close(); close()
process.exit(fail ? 1 : 0)
