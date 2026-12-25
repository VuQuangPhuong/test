// So tốc độ và độ chính xác của bộ dò mép trên ảnh giả lập. node test/quad.bench.mjs [thư mục ảnh thật] [thư mục ra]
import { chromium, photo, SHOTS } from './fixtures.mjs'
import { detectQuad, trackQuad, polishQuad } from '../src/lib/quad.js'
import { orderQuad } from '../src/lib/geometry.js'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const b = await chromium.launch(), p = await b.newPage(), q = await b.newPage()
const pix = async (buf, side) => {
  const r = await q.evaluate(async ([b64, side]) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b64; await i.decode(); const k = Math.min(1, side / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'medium'; g.drawImage(i, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data; let s = ''; for (let j = 0; j < d.length; j += 32768) s += String.fromCharCode(...d.subarray(j, j + 32768)); return [c.width, c.height, btoa(s)] }, [buf.toString('base64'), side])
  return [new Uint8ClampedArray(Buffer.from(r[2], 'base64')), r[0], r[1]]
}
const med = (fn, n = 40) => { const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); fn(); t.push(performance.now() - a) } return t.sort((x, y) => x - y)[n >> 1] }
let bad = 0
for (const s of SHOTS) {
  const { jpg, corners } = await photo(p, s), truth = orderQuad(corners)
  const err = (r, W, H) => (r ? Math.max(...orderQuad(r.map((c) => ({ x: (c.x + 0.5) / W, y: (c.y + 0.5) / H }))).map((c, i) => Math.hypot(c.x - truth[i].x, c.y - truth[i].y))) * 100 : NaN)
  const A = await pix(jpg, 320), B = await pix(jpg, 480), C = await pix(jpg, 1800)
  const d = detectQuad(...A, { fast: true }), D = detectQuad(...B)
  const tr = d && trackQuad(...A, d.quad.map((c) => ({ x: c.x + 4, y: c.y - 3 })))
  const pol = D && polishQuad(...C, D.quad.map((c) => ({ x: ((c.x + 0.5) * C[1]) / B[1] - 0.5, y: ((c.y + 0.5) * C[2]) / B[2] - 0.5 })))
  const e = [err(d?.quad, A[1], A[2]), err(tr?.quad, A[1], A[2]), err(D?.quad, B[1], B[2]), err(pol, C[1], C[2])]
  if (!(e[0] < 0.8 && e[1] < 0.8 && e[3] < 0.15)) bad++
  console.log(`${s.name.padEnd(30)} dò ${med(() => detectQuad(...A, { fast: true })).toFixed(1)} ms lệch ${e[0].toFixed(2)}% | bám ${d ? med(() => trackQuad(...A, d.quad)).toFixed(1) : '-'} ms lệch ${e[1].toFixed(2)}% | ảnh chụp lệch ${e[2].toFixed(2)}% → ${e[3].toFixed(3)}%`)
}
for (const desk of ['wood', 'gray', 'light', 'dark']) {
  const A = await pix((await photo(p, { desk, corners: SHOTS[0].corners, paper: false })).jpg, 320)
  const near = SHOTS[0].corners.map(([x, y]) => ({ x: (x / 1500) * A[1], y: (y / 2000) * A[2] }))
  const wrong = detectQuad(...A, { fast: true }), stuck = trackQuad(...A, near)
  if (wrong || stuck) bad++
  console.log(`bàn trống (${desk}): ${wrong ? 'NHẬN NHẦM ' + wrong.score.toFixed(2) : 'không nhận nhầm'}, dò ${med(() => detectQuad(...A, { fast: true, part: 'edges' })).toFixed(1)}/${med(() => detectQuad(...A, { fast: true, part: 'tones' })).toFixed(1)} ms, ${stuck ? 'BÁM NHẦM' : 'nhả khung khi lấy giấy đi'}`)
}
const [dir, out] = process.argv.slice(2)
if (dir) for (const f of readdirSync(dir)) {
  const J = readFileSync(`${dir}/${f}`), A = await pix(J, 320), B = await pix(J, 480), C = await pix(J, 1800)
  const d = detectQuad(...A, { fast: true }), D = detectQuad(...B), pol = D && polishQuad(...C, D.quad.map((c) => ({ x: (c.x * C[1]) / B[1], y: (c.y * C[2]) / B[2] })))
  console.log(f, 'nhanh', d?.score.toFixed(2), 'đầy đủ', D?.score.toFixed(2), 'tinh chỉnh', !!pol, med(() => detectQuad(...A, { fast: true }), 15).toFixed(1) + ' ms')
  const u = await q.evaluate(async ([b64, a, c]) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b64; await i.decode(); const o = document.createElement('canvas'), k = 420 / Math.max(i.naturalWidth, i.naturalHeight); o.width = i.naturalWidth * k; o.height = i.naturalHeight * k; const g = o.getContext('2d'); g.drawImage(i, 0, 0, o.width, o.height); for (const [pts, col, w] of [[a, '#0f0', 6], [c, '#f0f', 2]]) if (pts) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](p.x * o.width, p.y * o.height)); g.closePath(); g.stroke() } return o.toDataURL('image/jpeg', 0.85) }, [J.toString('base64'), d?.quad.map((c) => ({ x: c.x / A[1], y: c.y / A[2] })), (pol ?? null)?.map((c) => ({ x: c.x / C[1], y: c.y / C[2] }))])
  writeFileSync(`${out}/${f}.jpg`, Buffer.from(u.split(',')[1], 'base64'))
}
await b.close(); process.exit(bad ? 1 : 0)
