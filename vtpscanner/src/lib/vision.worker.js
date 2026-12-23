/* Worker xử lý ảnh bằng OpenCV: dò mép giấy, nắn phẳng, bộ lọc, tách nét mực. */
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
  detect: ({ img }) => scope((keep, mat) => detect(img, keep, mat)),
  render: (a) => scope((keep, mat) => render(a, keep, mat)),
  ink: (a) => scope((keep, mat) => ink(a, keep, mat)),
}

/* ---------- Dò mép giấy ---------- */
function detect(img, keep, mat) {
  const src = fromImage(keep, img)
  const W = src.cols, H = src.rows
  const rgb = mat(), gray = mat(), hsv = mat()
  cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB)
  cv.cvtColor(rgb, gray, cv.COLOR_RGB2GRAY)
  cv.cvtColor(rgb, hsv, cv.COLOR_RGB2HSV)
  const chans = keep(new cv.MatVector())
  cv.split(hsv, chans)
  const sat = keep(chans.get(1))

  const k3 = keep(cv.Mat.ones(3, 3, cv.CV_8U))
  const k9 = keep(cv.Mat.ones(9, 9, cv.CV_8U))
  const smooth = mat()
  // đóng hình thái xoá chữ trên giấy, chỉ còn mép lớn
  cv.morphologyEx(gray, smooth, cv.MORPH_CLOSE, k9)
  cv.GaussianBlur(smooth, smooth, new cv.Size(5, 5), 0)
  const satS = mat()
  cv.medianBlur(sat, satS, 7)

  const edges = [[30, 90], [12, 40]].map(([lo, hi]) => { const e = mat(); cv.Canny(smooth, e, lo, hi); return e })
  const satE = mat()
  cv.Canny(satS, satE, 25, 75)
  const support = mat()
  cv.bitwise_or(edges[1], satE, support)
  cv.dilate(support, support, k3, new cv.Point(-1, -1), 2)

  const masks = []
  for (const e of [...edges, satE]) { const m = mat(); cv.dilate(e, m, k3, new cv.Point(-1, -1), 2); masks.push(m) }
  const o1 = mat(); cv.threshold(smooth, o1, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); masks.push(o1)
  const o2 = mat(); cv.threshold(satS, o2, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU); masks.push(o2)

  let best = null
  for (const mask of masks) {
    const contours = keep(new cv.MatVector())
    cv.findContours(mask, contours, mat(), cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i)
      try {
        const r = cv.boundingRect(c)
        if (r.width * r.height < W * H * 0.08) continue
        const q = quadOf(c)
        if (!q) continue
        const score = rate(q, support, W, H)
        if (score && (!best || score > best.score)) best = { q, score }
      } finally { c.delete() }
    }
  }
  if (best) best.q = refine(best.q, smooth, sat, W, H)
  return best ? { corners: best.q.map((p) => ({ x: clamp01(p.x / W), y: clamp01(p.y / H) })), score: best.score } : null
}
const clamp01 = (v) => Math.min(1, Math.max(0, v))

function quadOf(contour) {
  const hull = new cv.Mat(), ap = new cv.Mat()
  try {
    cv.convexHull(contour, hull)
    const per = cv.arcLength(hull, true)
    for (let eps = 0.015; eps <= 0.09; eps += 0.0125) {
      cv.approxPolyDP(hull, ap, eps * per, true)
      if (ap.rows === 4) {
        const area = cv.contourArea(ap)
        if (area < cv.contourArea(hull) * 0.88) return null
        const d = ap.data32S
        return [0, 1, 2, 3].map((i) => ({ x: d[i * 2], y: d[i * 2 + 1] }))
      }
      if (ap.rows < 4) return null
    }
    return null
  } finally { hull.delete(); ap.delete() }
}

/**
 * Bám sát mép giấy: trên mỗi cạnh lấy nhiều lát cắt vuông góc, tìm chỗ sáng/tối (hoặc màu) đổi mạnh nhất,
 * khớp đường thẳng bền với nhiễu rồi giao các đường để ra góc mới.
 */
function refine(raw, gray, sat, W, H) {
  let turn = 0
  for (let i = 0; i < 4; i++) turn += raw[i].x * raw[(i + 1) % 4].y - raw[(i + 1) % 4].x * raw[i].y
  const q = turn > 0 ? raw : [...raw].reverse() // chiều kim đồng hồ
  const R = 7
  const at = (d, x, y) => {
    const x0 = Math.max(0, Math.min(W - 2, Math.floor(x))), y0 = Math.max(0, Math.min(H - 2, Math.floor(y)))
    const fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0)), i = y0 * W + x0
    return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + W] * (1 - fx) + d[i + W + 1] * fx) * fy
  }
  const lines = []
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], len = Math.hypot(b.x - a.x, b.y - a.y)
    const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len, nx = -ty, ny = tx
    const pts = []
    for (let s = len * 0.06; s <= len * 0.94; s += Math.max(2, len / 80)) {
      const px = a.x + tx * s, py = a.y + ty * s
      let top = 9, off = null
      const g = []
      for (let r = -R; r <= R; r++) {
        const u = [px + nx * (r - 1), py + ny * (r - 1)], v = [px + nx * (r + 1), py + ny * (r + 1)]
        if (Math.min(u[0], v[0], u[1], v[1]) < 0 || Math.max(u[0], v[0]) > W - 1 || Math.max(u[1], v[1]) > H - 1) { g.push(0); continue }
        g.push(Math.abs(at(gray.data, ...u) - at(gray.data, ...v)) + 0.5 * Math.abs(at(sat.data, ...u) - at(sat.data, ...v)))
      }
      for (let k = 1; k < g.length - 1; k++) if (g[k] > top && g[k] >= g[k - 1] && g[k] >= g[k + 1]) {
        top = g[k]
        const den = g[k - 1] - 2 * g[k] + g[k + 1]
        off = k - R + (den ? (0.5 * (g[k - 1] - g[k + 1])) / den : 0)
      }
      if (off != null) pts.push([s, off])
    }
    // off ≈ m*s + c; ba vòng bỏ điểm lệch
    let use = pts, m = 0, c = 0
    for (let k = 0; k < 3 && use.length >= 8; k++) {
      const n = use.length, sx = use.reduce((v, p) => v + p[0], 0), sy = use.reduce((v, p) => v + p[1], 0)
      const sxx = use.reduce((v, p) => v + p[0] * p[0], 0), sxy = use.reduce((v, p) => v + p[0] * p[1], 0)
      m = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1); c = (sy - m * sx) / n
      const res = pts.map((p) => Math.abs(p[1] - m * p[0] - c)).sort((x, y) => x - y)
      const lim = Math.max(0.6, res[res.length >> 1] * 2)
      use = pts.filter((p) => Math.abs(p[1] - m * p[0] - c) <= lim)
    }
    if (use.length < 8 || use.length < pts.length * 0.4) { m = 0; c = 0 }
    c += 0.8 // lùi vào trong giấy một chút (pháp tuyến hướng vào tâm) để không dính viền bàn
    lines.push([a.x + nx * c, a.y + ny * c, tx + nx * m, ty + ny * m])
  }
  const out = lines.map((l, i) => {
    const k = lines[(i + 3) % 4], det = k[2] * l[3] - k[3] * l[2]
    if (Math.abs(det) < 1e-3) return q[i]
    const t = ((l[0] - k[0]) * l[3] - (l[1] - k[1]) * l[2]) / det
    return { x: k[0] + k[2] * t, y: k[1] + k[3] * t }
  })
  return out.every((p, i) => Math.hypot(p.x - q[i].x, p.y - q[i].y) < R * 1.6) ? out : q
}

function rate(q, support, W, H) {
  let area = 0
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; area += a.x * b.y - b.x * a.y }
  area = Math.abs(area) / 2 / (W * H)
  if (area < 0.08 || area > 0.985) return 0
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4]
    const cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) /
      (Math.hypot(a.x - b.x, a.y - b.y) * Math.hypot(c.x - b.x, c.y - b.y) || 1)
    if (Math.abs(cos) > 0.64) return 0 // góc phải trong khoảng 50°–130°
  }
  // Mỗi cạnh phải thật sự nằm trên mép có trong ảnh
  let worst = 1, sum = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4]
    const n = Math.max(8, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 3))
    let hit = 0
    for (let k = 0; k <= n; k++) {
      const x = Math.round(a.x + ((b.x - a.x) * k) / n), y = Math.round(a.y + ((b.y - a.y) * k) / n)
      const border = x <= 2 || y <= 2 || x >= W - 3 || y >= H - 3
      if (border) hit += 0.5
      else if (support.data[y * W + x]) hit++
    }
    const s = hit / (n + 1)
    worst = Math.min(worst, s); sum += s
  }
  if (worst < 0.35 || sum / 4 < 0.6) return 0
  return (sum / 4) * (0.5 + worst / 2) * Math.pow(area, 0.4)
}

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
