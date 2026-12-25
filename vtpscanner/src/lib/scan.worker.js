// Luồng riêng cho máy ảnh: không bao giờ phải chờ việc xử lý trang ở luồng OpenCV.
import { detectQuad, trackQuad, polishQuad } from './quad.js'

let prev = null, age = 0, turn = 0, warm = true, view, ctx
const FULL_EVERY = 12 // cứ 12 khung hình thì dò lại từ đầu một lần, phòng khi đang bám nhầm

function read(bitmap) {
  if (!view || view.width !== bitmap.width || view.height !== bitmap.height) {
    view = new OffscreenCanvas(bitmap.width, bitmap.height)
    ctx = view.getContext('2d', { willReadFrequently: true, alpha: false })
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, view.width, view.height)
}
const norm = (q, W, H) => q.map((p) => ({ x: (p.x + 0.5) / W, y: (p.y + 0.5) / H }))
const px = (q, W, H) => q.map((p) => ({ x: p.x * W - 0.5, y: p.y * H - 0.5 }))
const clamp = (q) => q.map((p) => ({ x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }))

const ops = {
  reset() { prev = null; return null },
  frame({ bitmap, img }) {
    warm = false
    const { data, width: W, height: H } = bitmap ? read(bitmap) : img
    let hit = prev && ++age < FULL_EVERY ? trackQuad(data, W, H, px(prev, W, H)) : null
    const tracked = !!hit
    if (!hit) { hit = detectQuad(data, W, H, { fast: true, part: prev ? undefined : turn++ % 2 ? 'tones' : 'edges' }); age = 0 }
    if (!hit && prev) hit = trackQuad(data, W, H, px(prev, W, H))
    prev = hit ? norm(hit.quad, W, H) : null
    return prev && { corners: clamp(prev), tracked }
  },
  /** Ảnh chụp: small ~480px để tìm, large ~1800px để chỉnh góc. hint: khung đang thấy trên màn hình lúc bấm. */
  still({ bitmap, small: s, large: l, hint }) {
    if (bitmap) { const b = shrink(bitmap, 1800); bitmap.close(); l = pixelsOf(b); s = pixelsOf(shrink(b, 480)) }
    const at = (im, fn) => { const r = fn(im); return r && norm(r.quad, im.width, im.height) }
    const q = (hint && at(s, (im) => trackQuad(im.data, im.width, im.height, px(hint, im.width, im.height)))) ||
      at(s, (im) => detectQuad(im.data, im.width, im.height)) || at(half(s), (im) => detectQuad(im.data, im.width, im.height))
    if (!q) return null
    // lùi 2 px vào trong giấy để không dính viền bàn
    const fine = polishQuad(l.data, l.width, l.height, px(q, l.width, l.height), 2)
    return { corners: clamp(fine ? norm(fine, l.width, l.height) : q) }
  },
}
function shrink(src, side) {
  const k = Math.min(1, side / Math.max(src.width, src.height))
  const c = new OffscreenCanvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)))
  const g = c.getContext('2d', { willReadFrequently: true, alpha: false })
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, c.width, c.height)
  return c
}
const pixelsOf = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height)
/** Thu còn 2/3: có ảnh quá nhiều chi tiết chỉ lộ rõ mép giấy ở cỡ nhỏ. */
function half(s) {
  const W = Math.round((s.width * 2) / 3), H = Math.round((s.height * 2) / 3), d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(s.width - 2, Math.floor(x * 1.5)), sy = Math.min(s.height - 2, Math.floor(y * 1.5)), i = (sy * s.width + sx) * 4, o = (y * W + x) * 4
    for (let c = 0; c < 3; c++) d[o + c] = (s.data[i + c] + s.data[i + 4 + c] + s.data[i + s.width * 4 + c] + s.data[i + s.width * 4 + 4 + c]) >> 2
  }
  return { data: d, width: W, height: H }
}
onmessage = ({ data: { id, op, ...a } }) => {
  const t = performance.now()
  try { postMessage({ id, ok: true, out: ops[op](a), ms: performance.now() - t }) } catch (e) { postMessage({ id, ok: false, error: String(e?.message ?? e) }) }
}
let bitmaps = false
try { bitmaps = !!new OffscreenCanvas(2, 2).getContext('2d') } catch {}
postMessage({ hello: true, bitmaps })

// Chạy nháp trên hình tự vẽ để trình duyệt biên dịch sẵn mã; nếu không, lần dò đầu tiên trên máy yếu mất cả giây.
function rehearse(n) {
  if (!warm || !n) return
  const W = 240, H = 320, d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.fill(x > 40 + n && x < 200 && y > 50 && y < 280 - n ? 215 : 60 + ((x * 7 + y * 13) % 24), (y * W + x) * 4, (y * W + x) * 4 + 4)
  const hit = detectQuad(d, W, H)
  if (hit) trackQuad(d, W, H, hit.quad)
  setTimeout(rehearse, 0, n - 1)
}
setTimeout(rehearse, 0, 12)
