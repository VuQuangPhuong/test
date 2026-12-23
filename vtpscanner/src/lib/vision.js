import opencvUrl from '@techstark/opencv-js/dist/opencv.js?url'
import { outputSize, ratioValue } from './geometry.js'

let worker, seq = 0
const waiting = new Map()

export function startVision() {
  if (worker) return
  worker = new Worker(new URL('./vision.worker.js', import.meta.url))
  worker.onmessage = ({ data }) => {
    const p = waiting.get(data.id)
    waiting.delete(data.id)
    data.ok ? p?.resolve(data.out) : p?.reject(new Error(data.error))
  }
  worker.onerror = (e) => {
    for (const p of waiting.values()) p.reject(new Error(e.message || 'Bộ xử lý ảnh dừng đột ngột'))
    waiting.clear()
    worker = null
  }
  worker.postMessage({ op: 'init', url: new URL(opencvUrl, location.href).href })
}

function call(op, args) {
  startVision()
  const id = ++seq
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, op, ...args }, [args.img.data.buffer])
  })
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}
/** iOS giữ bộ nhớ canvas rất lâu; thu nhỏ để trả lại ngay. */
export const freeCanvas = (c) => { c.width = c.height = 1 }

export async function loadImage(blob) {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Không mở được ảnh này. Hãy dùng ảnh JPG hoặc PNG.')); img.src = url })
    return img
  } finally { setTimeout(() => URL.revokeObjectURL(url), 0) }
}
export function drawScaled(source, sw, sh, maxSide) {
  const k = Math.min(1, maxSide / Math.max(sw, sh))
  const c = makeCanvas(sw * k, sh * k)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(source, 0, 0, c.width, c.height)
  return c
}
export const pixels = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height)
export function toCanvas(out) {
  const c = makeCanvas(out.width, out.height)
  c.getContext('2d').putImageData(new ImageData(out.data, out.width, out.height), 0, 0)
  return c
}
export const toBlob = (c, type = 'image/jpeg', q = 0.92) =>
  new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('Không đủ bộ nhớ để tạo ảnh'))), type, q))

/** Dò mép giấy trong canvas/video. Trả về 4 góc chuẩn hoá hoặc null. */
export async function detectCorners(source, sw, sh, side = 480) {
  const c = drawScaled(source, sw, sh, side)
  const img = pixels(c)
  freeCanvas(c)
  return call('detect', { img })
}

/** Dựng trang hoàn chỉnh (cắt, xoay, lọc, chữ ký) từ ảnh gốc và thông số chỉnh sửa. */
export async function renderPage(page, original, maxSide) {
  const img = await loadImage(original)
  const iw = img.naturalWidth, ih = img.naturalHeight
  const out = outputSize(page.corners, iw, ih, page.mode === 'rect' ? null : ratioValue(page.ratio), maxSide)
  const natural = outputSize(page.corners, iw, ih, page.mode === 'rect' ? null : ratioValue(page.ratio))
  // Ảnh nguồn chỉ cần lớn hơn kết quả một chút
  const k = Math.min(1, (Math.max(out.w, out.h) / Math.max(natural.w, natural.h)) * 1.25)
  const src = drawScaled(img, iw, ih, Math.max(iw, ih) * k)
  const data = pixels(src)
  freeCanvas(src)
  const res = await call('render', {
    img: data, corners: page.corners, out, flipH: page.flipH, flipV: page.flipV, turns: page.turns,
    filter: page.filter, brightness: page.brightness, contrast: page.contrast,
  })
  const canvas = toCanvas(res)
  if (page.marks?.length) await drawMarks(canvas, page.marks)
  return canvas
}

export async function drawMarks(canvas, marks) {
  const g = canvas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  const unit = Math.sqrt(canvas.width * canvas.height)
  for (const m of marks) {
    const img = await loadImage(m.image)
    const w = m.size * unit, h = (w * img.naturalHeight) / img.naturalWidth
    g.save()
    g.translate(m.cx * canvas.width, m.cy * canvas.height)
    g.rotate((m.angle * Math.PI) / 180)
    g.drawImage(img, -w / 2, -h / 2, w, h)
    g.restore()
  }
}

/** Ảnh chụp chữ ký trên giấy → PNG nền trong suốt. */
export async function extractInk(canvas, color) {
  const res = await call('ink', { img: pixels(canvas), color })
  if (!res) throw new Error('Không thấy nét chữ ký. Hãy chụp gần hơn, bút đậm trên giấy trắng.')
  return toBlob(toCanvas(res), 'image/png')
}
