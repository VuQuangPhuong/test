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

// Hai cách lấy khung hình video, máy nào hợp cách nào thì khác nhau:
//   bitmap: GPU thu nhỏ rồi chuyển sang luồng khác, giao diện không phải đọc điểm ảnh
//   read:   thu nhỏ và đọc điểm ảnh ngay tại đây
// Mấy khung hình đầu thử xen kẽ cả hai rồi giữ cách nhanh hơn.
const TRIES = 5
const small = {}
let trials, mode
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
function pickMode() {
  if (!bitmaps) return 'read'
  if (!mode && trials.bitmap.length >= TRIES && trials.read.length >= TRIES) {
    // bỏ lần đầu còn "nguội"; ngang ngửa nhau thì chọn bitmap vì giao diện được rảnh tay
    mode = median(trials.bitmap.slice(1)) <= median(trials.read.slice(1)) * 1.5 ? 'bitmap' : 'read'
  }
  return mode ?? (trials.bitmap.length <= trials.read.length ? 'bitmap' : 'read')
}
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('Đọc khung hình quá lâu')), ms) })]).finally(() => clearTimeout(t)) }

/** Dò trên khung hình hiện tại của video. */
export async function scanFrame(video) {
  const k = LIVE_SIDE / Math.max(video.videoWidth, video.videoHeight)
  const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k)
  const how = pickMode(), t0 = performance.now()
  let s = small[how]
  if (!s || s.c.width !== w || s.c.height !== h) {
    const c = makeCanvas(w, h)
    s = small[how] = { c, g: c.getContext('2d', { alpha: false, willReadFrequently: how === 'read' }) }
    s.g.imageSmoothingQuality = how === 'read' ? 'low' : 'medium'
  }
  try {
    s.g.drawImage(video, 0, 0, w, h)
    let r
    if (how === 'bitmap') { const bitmap = await within(createImageBitmap(s.c), 1500); r = await within(call('frame', { bitmap }, [bitmap]), 1500) } else { const img = s.g.getImageData(0, 0, w, h); r = await within(call('frame', { img }, [img.data.buffer]), 3000) }
    const total = performance.now() - t0
    if (!mode) trials[how].push(total - r.ms)
    return { corners: r.out ? orderQuad(r.out.corners) : null, tracked: !!r.out?.tracked, ms: r.ms, total, how }
  } catch (e) {
    if (how === 'bitmap') { bitmaps = false; return { corners: null, tracked: false, ms: 0, total: performance.now() - t0, how } } // cách này không chạy được trên máy: chuyển hẳn sang cách kia
    throw e
  }
}
export function resetScan() {
  trials = { bitmap: [], read: [] }; mode = undefined
  small.bitmap = small.read = undefined
  return call('reset', {})
}
trials = { bitmap: [], read: [] }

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
