// Phía giao diện của bộ dò mép giấy.
import { drawScaled, pixels, freeCanvas, makeCanvas } from './vision.js'
import { orderQuad } from './geometry.js'

const LIVE_SIDE = 320
let worker, bitmaps = false, seq = 0
const waiting = new Map()

export function startScan() {
  if (worker) return
  worker = new Worker(new URL('./scan.worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.hello) { bitmaps = data.bitmaps && 'createImageBitmap' in window; return }
    const p = waiting.get(data.id)
    waiting.delete(data.id)
    data.ok ? p.resolve({ out: data.out, ms: data.ms }) : p.reject(new Error(data.error))
  }
  worker.onerror = (e) => { for (const p of waiting.values()) p.reject(new Error(e.message || 'Bộ dò mép giấy dừng đột ngột')); waiting.clear(); worker = null }
}
function call(op, args, transfer = []) {
  startScan()
  const id = ++seq
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, op, ...args }, transfer) })
}

let small, sctx
/**
 * Dò trên một khung hình video. Khung hình được thu nhỏ bằng GPU rồi chuyển nguyên sang luồng khác,
 * nên giao diện không phải đọc điểm ảnh.
 */
export async function scanFrame(video) {
  const k = LIVE_SIDE / Math.max(video.videoWidth, video.videoHeight)
  const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k)
  if (!small || small.width !== w || small.height !== h) {
    small = makeCanvas(w, h)
    sctx = small.getContext('2d', { alpha: false, willReadFrequently: !bitmaps })
    sctx.imageSmoothingQuality = 'medium'
  }
  sctx.drawImage(video, 0, 0, w, h)
  let r
  if (bitmaps) { const bitmap = await createImageBitmap(small); r = await call('frame', { bitmap }, [bitmap]) } else { const img = sctx.getImageData(0, 0, w, h); r = await call('frame', { img }, [img.data.buffer]) }
  return { corners: r.out ? orderQuad(r.out.corners) : null, tracked: !!r.out?.tracked, ms: r.ms }
}
export const resetScan = () => { small = null; return call('reset', {}) }

/** Tìm 4 góc tờ giấy trong ảnh tĩnh (canvas hoặc <img>), chính xác tới cỡ điểm ảnh. Không thấy thì trả null. */
export async function detectCorners(source, sw, sh, hint) {
  startScan()
  if (bitmaps) {
    const bitmap = await createImageBitmap(source)
    const { out } = await call('still', { bitmap, hint }, [bitmap])
    return out ? orderQuad(out.corners) : null
  }
  const l = drawScaled(source, sw, sh, 1800), s = drawScaled(l, l.width, l.height, 480)
  const large = pixels(l), sm = pixels(s)
  freeCanvas(l); freeCanvas(s)
  const { out } = await call('still', { large, small: sm, hint }, [large.data.buffer, sm.data.buffer])
  return out ? orderQuad(out.corners) : null
}
