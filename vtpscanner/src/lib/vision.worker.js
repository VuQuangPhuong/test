/* Worker xử lý ảnh bằng OpenCV: nắn phẳng, bộ lọc, tách nét mực. */
let cv
const ready = new Promise((resolve, reject) => {
  self.onmessage = (e) => {
    if (e.data.op !== 'init') return
    self.onmessage = handle
    try {
      importScripts(e.data.url)
      const mod = self.cv
      const done = (m) => { cv = m; resolve() }
      if (mod && mod.Mat) done(mod)
      else if (mod && typeof mod.then === 'function') mod.then((m) => { delete m.then; done(m) }, reject)
      else mod.onRuntimeInitialized = () => done(mod)
    } catch (err) { reject(err) }
  }
})

async function handle(e) {
  const { id, op, ...a } = e.data
  try {
    await ready
    const out = ops[op](a)
    postMessage({ id, ok: true, out }, out && out.data ? [out.data.buffer] : [])
  } catch (err) {
    const msg = typeof err === 'number' ? `OpenCV ${err}` : String((err && err.message) || err)
    postMessage({ id, ok: false, error: msg })
  }
}

/** Gom Mat để luôn giải phóng bộ nhớ WASM, kể cả khi lỗi. */
function scope(fn) {
  const mats = []
  const keep = (m) => { mats.push(m); return m }
  try { return fn(keep, () => keep(new cv.Mat())) } finally { mats.forEach((m) => { if (!m.isDeleted()) m.delete() }) }
}
const fromImage = (keep, img) => {
  const m = keep(new cv.Mat(img.height, img.width, cv.CV_8UC4))
  m.data.set(img.data)
  return m
}
const toImage = (m) => ({ data: new Uint8ClampedArray(m.data), width: m.cols, height: m.rows })

const ops = {
  render: (a) => scope((keep, mat) => render(a, keep, mat)),
  ink: (a) => scope((keep, mat) => ink(a, keep, mat)),
}

const clamp01 = (v) => Math.min(1, Math.max(0, v))

/* ---------- Nắn phẳng + lật/xoay + bộ lọc ---------- */
function render({ img, corners, out, flipH, flipV, turns, filter, brightness, contrast }, keep, mat) {
  const src = fromImage(keep, img)
  let m = mat()
  const px = corners.flatMap((p) => [p.x * img.width, p.y * img.height])
  const from = keep(cv.matFromArray(4, 1, cv.CV_32FC2, px))
  const to = keep(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, out.w, 0, out.w, out.h, 0, out.h]))
  const M = keep(cv.getPerspectiveTransform(from, to))
  const shrink = src.cols * src.rows > out.w * out.h * 4
  cv.warpPerspective(src, m, M, new cv.Size(out.w, out.h), shrink ? cv.INTER_AREA : cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar())
  src.delete()

  if (turns) { const r = mat(); cv.rotate(m, r, [0, cv.ROTATE_90_CLOCKWISE, cv.ROTATE_180, cv.ROTATE_90_COUNTERCLOCKWISE][turns]); m = r }
  if (flipH || flipV) { const f = mat(); cv.flip(m, f, flipH && flipV ? -1 : flipH ? 1 : 0); m = f }

  const rgb = mat()
  cv.cvtColor(m, rgb, cv.COLOR_RGBA2RGB)
  m.delete()
  let res = rgb
  if (filter === 'enhance') res = levels(flatten(rgb, keep, mat), 150, 226, mat, keep)
  else if (filter === 'gray') {
    const g = mat(); cv.cvtColor(rgb, g, cv.COLOR_RGB2GRAY)
    res = levels(flatten(g, keep, mat), 120, 235, mat, keep)
  } else if (filter === 'bw') {
    const g = mat(); cv.cvtColor(rgb, g, cv.COLOR_RGB2GRAY)
    const f = flatten(g, keep, mat)
    cv.GaussianBlur(f, f, new cv.Size(3, 3), 0)
    const b = mat()
    const block = Math.max(15, Math.round(Math.max(f.cols, f.rows) / 45)) | 1
    cv.adaptiveThreshold(f, b, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, block, 14)
    // vùng đen lớn (nền biểu mẫu, ảnh) vẫn giữ đen
    const dark = mat(); cv.threshold(f, dark, 90, 255, cv.THRESH_BINARY)
    cv.bitwise_and(b, dark, b)
    res = b
  }
  if (brightness || contrast) {
    const k = contrast >= 0 ? 1 + contrast / 60 : 1 + contrast / 130
    const adj = mat()
    res.convertTo(adj, -1, k, 128 - 128 * k + brightness * 1.1)
    res = adj
  }
  const rgba = mat()
  cv.cvtColor(res, rgba, res.channels() === 1 ? cv.COLOR_GRAY2RGBA : cv.COLOR_RGB2RGBA)
  return toImage(rgba)
}

/** Chia cho nền giấy ước lượng: bóng tay và ánh sáng lệch biến mất, giấy thành trắng. */
function flatten(m, keep, mat) {
  const small = mat(), bg = mat(), out = mat()
  const k = 320 / Math.max(m.cols, m.rows)
  if (k < 1) cv.resize(m, small, new cv.Size(Math.max(8, Math.round(m.cols * k)), Math.max(8, Math.round(m.rows * k))), 0, 0, cv.INTER_AREA)
  else m.copyTo(small)
  cv.dilate(small, small, keep(cv.Mat.ones(9, 9, cv.CV_8U)))
  cv.medianBlur(small, small, 15)
  cv.GaussianBlur(small, small, new cv.Size(9, 9), 0)
  cv.resize(small, bg, new cv.Size(m.cols, m.rows), 0, 0, cv.INTER_LINEAR)
  // Không kéo sáng vùng vốn rất tối (ảnh in, nền màu đậm)
  const floor = keep(new cv.Mat(bg.rows, bg.cols, bg.type(), new cv.Scalar(70, 70, 70, 70)))
  cv.max(bg, floor, bg)
  cv.divide(m, bg, out, 255, -1)
  return out
}

function levels(m, lo, hi, mat, keep) {
  const lut = keep(new cv.Mat(1, 256, cv.CV_8U))
  for (let i = 0; i < 256; i++) {
    const t = clamp01((i - lo * 0.55) / (hi - lo * 0.55))
    lut.data[i] = Math.round(255 * (t * t * (3 - 2 * t) * 0.55 + t * 0.45))
  }
  const out = mat()
  cv.LUT(m, lut, out)
  return out
}

/* ---------- Tách chữ ký khỏi nền giấy ---------- */
function ink({ img, color }, keep, mat) {
  const src = fromImage(keep, img), g = mat()
  cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY)
  const f = flatten(g, keep, mat)
  cv.GaussianBlur(f, f, new cv.Size(3, 3), 0)
  const W = f.cols, H = f.rows, d = f.data
  const alpha = new Uint8ClampedArray(W * H)
  const mask = keep(new cv.Mat(H, W, cv.CV_8U))
  for (let i = 0; i < d.length; i++) {
    const t = clamp01((205 - d[i]) / 85)
    alpha[i] = 255 * t
    mask.data[i] = t > 0.35 ? 255 : 0
  }
  // Bỏ hạt bụi: chỉ giữ mảng nét đủ lớn, rồi cắt sát chữ ký
  const labels = mat(), stats = mat(), cent = mat()
  const n = cv.connectedComponentsWithStats(mask, labels, stats, cent, 8, cv.CV_32S)
  const minArea = Math.max(12, W * H * 0.00004)
  const ok = new Uint8Array(n)
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let i = 1; i < n; i++) {
    const [x, y, w, h, area] = [0, 1, 2, 3, 4].map((j) => stats.intAt(i, j))
    if (area < minArea) continue
    ok[i] = 1
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h)
  }
  if (x1 < 0) return null
  const pad = 6
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + pad); y1 = Math.min(H, y1 + pad)
  const keepMask = keep(new cv.Mat(H, W, cv.CV_8U))
  const L = labels.data32S
  for (let i = 0; i < L.length; i++) keepMask.data[i] = ok[L[i]] ? 255 : 0
  cv.dilate(keepMask, keepMask, keep(cv.Mat.ones(5, 5, cv.CV_8U)))
  const w = x1 - x0, h = y1 - y0
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y + y0) * W + x + x0, o = (y * w + x) * 4
    out[o] = color[0]; out[o + 1] = color[1]; out[o + 2] = color[2]
    out[o + 3] = keepMask.data[s] ? alpha[s] : 0
  }
  return { data: out, width: w, height: h }
}
