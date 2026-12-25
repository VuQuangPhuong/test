// Dò và bám 4 góc tờ giấy. JavaScript thuần trên mảng số, không cần OpenCV nên chạy được ngay từ khung hình đầu.
// Toạ độ trong file này là pixel của ảnh đưa vào; góc trả về theo chiều kim đồng hồ.

/** Bộ đệm dùng lại giữa các khung hình để không phải dọn rác liên tục. */
const pool = new Map()
function buf(name, Type, n) {
  let b = pool.get(name)
  if (!b || b.length !== n) pool.set(name, (b = new Type(n)))
  return b
}

function toGray(rgba, n, out) {
  for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8
  return out
}
function toSat(rgba, n, out) {
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2]
    const hi = r > g ? (r > b ? r : b) : g > b ? g : b, lo = r < g ? (r < b ? r : b) : g < b ? g : b
    out[i] = hi ? ((hi - lo) * 255) / Math.max(hi, 48) : 0
  }
  return out
}
/** Lọc lớn nhất (sign=1) hoặc nhỏ nhất (sign=-1) theo hàng rồi theo cột, bán kính r. */
function extreme(src, W, H, r, sign, out, tmp) {
  for (let y = 0; y < H; y++) for (let x = 0, o = y * W; x < W; x++) {
    let v = src[o + x]
    const a = x < r ? 0 : x - r, b = x + r >= W ? W - 1 : x + r
    if (sign > 0) { for (let k = a; k <= b; k++) if (src[o + k] > v) v = src[o + k] } else for (let k = a; k <= b; k++) if (src[o + k] < v) v = src[o + k]
    tmp[o + x] = v
  }
  for (let y = 0; y < H; y++) {
    const a = y < r ? 0 : y - r, b = y + r >= H ? H - 1 : y + r, o = y * W
    for (let x = 0; x < W; x++) out[o + x] = tmp[a * W + x]
    for (let k = a + 1; k <= b; k++) for (let x = 0, p = k * W; x < W; x++) { const v = tmp[p + x]; if (sign > 0 ? v > out[o + x] : v < out[o + x]) out[o + x] = v }
  }
  return out
}
function blur(src, W, H, out, tmp) {
  for (let y = 0; y < H; y++) for (let x = 0, o = y * W; x < W; x++) tmp[o + x] = (src[o + (x ? x - 1 : 0)] + 2 * src[o + x] + src[o + (x < W - 1 ? x + 1 : x)] + 2) >> 2
  for (let y = 0; y < H; y++) for (let x = 0, o = y * W, u = y ? o - W : o, d = y < H - 1 ? o + W : o; x < W; x++) out[o + x] = (tmp[u + x] + 2 * tmp[o + x] + tmp[d + x] + 2) >> 2
  return out
}
function addGradient(src, W, H, k, out) {
  for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
    const a = src[i - W - 1], b = src[i - W + 1], c = src[i + W - 1], d = src[i + W + 1]
    const gx = b + 2 * src[i + 1] + d - a - 2 * src[i - 1] - c, gy = c + 2 * src[i + W] + d - a - 2 * src[i - W] - b
    const m = (Math.hypot(gx, gy) * k) / 4
    if (m > out[i]) out[i] = m > 255 ? 255 : m
  }
}
/** Ngưỡng tách hai nhóm sáng tối rõ nhất trong khoảng giá trị [lo, hi]. */
function otsu(src, total, lo = 0, hi = 255) {
  const hist = new Float64Array(256)
  for (let i = 0; i < total; i++) hist[src[i]]++
  let sum = 0, n = 0
  for (let i = lo; i <= hi; i++) { sum += i * hist[i]; n += hist[i] }
  let w = 0, s = 0, best = -1, t = 127
  for (let i = lo; i <= hi; i++) {
    w += hist[i]; s += i * hist[i]
    if (!w || w === n) continue
    const v = (sum * w - s * n) ** 2 / (w * (n - w))
    if (v > best) { best = v; t = i }
  }
  return t
}

/**
 * Mọi mảng liền nhau có mask === want, đủ lớn → bao lồi của mảng.
 * Phần giấy nằm gọn trong viền mép là một mảng như vậy.
 */
function hulls(mask, want, W, H, minBox, visit) {
  const n = W * H, seen = buf('seen', Uint8Array, n), stack = buf('stack', Int32Array, n)
  const lo = buf('lo', Int32Array, H), hi = buf('hi', Int32Array, H)
  seen.fill(0)
  for (let s = 0; s < n; s++) {
    if (seen[s] || mask[s] !== want) continue
    let top = 0, y0 = H, y1 = -1, x0 = W, x1 = -1
    lo.fill(W); hi.fill(-1)
    stack[top++] = s; seen[s] = 1
    while (top) {
      const i = stack[--top], y = (i / W) | 0, x = i - y * W
      if (x < lo[y]) lo[y] = x
      if (x > hi[y]) hi[y] = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (x > 0 && !seen[i - 1] && mask[i - 1] === want) { seen[i - 1] = 1; stack[top++] = i - 1 }
      if (x < W - 1 && !seen[i + 1] && mask[i + 1] === want) { seen[i + 1] = 1; stack[top++] = i + 1 }
      if (y > 0 && !seen[i - W] && mask[i - W] === want) { seen[i - W] = 1; stack[top++] = i - W }
      if (y < H - 1 && !seen[i + W] && mask[i + W] === want) { seen[i + W] = 1; stack[top++] = i + W }
    }
    if ((x1 - x0) * (y1 - y0) < minBox) continue
    // hàng nào cũng chỉ cần điểm trái nhất và phải nhất
    const L = [], R = []
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    for (let y = y0; y <= y1; y++) if (hi[y] >= 0) {
      const l = [lo[y], y], r = [hi[y], y]
      while (L.length > 1 && turn(L[L.length - 2], L[L.length - 1], l) >= 0) L.pop()
      while (R.length > 1 && turn(R[R.length - 2], R[R.length - 1], r) <= 0) R.pop()
      L.push(l); R.push(r)
    }
    visit([...R, ...L.reverse()].map(([x, y]) => ({ x, y })))
  }
}
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const b = p[(i + 1) % p.length]; a += p[i].x * b.y - b.x * p[i].y } return a / 2 }

/** Bỏ dần cạnh ngắn nhất của bao lồi bằng cách kéo dài hai cạnh kề, tới khi còn 4 cạnh. */
function quadOf(hull) {
  const p = hull.filter((a, i) => { const b = hull[(i + 1) % hull.length]; return a.x !== b.x || a.y !== b.y })
  const full = Math.abs(area(p))
  if (p.length < 4 || full < 1) return null
  while (p.length > 4) {
    let best = null
    for (let i = 0; i < p.length; i++) {
      const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n]
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - d.x, vy = c.y - d.y, det = ux * vy - uy * vx
      if (Math.abs(det) < 1e-9) continue
      const t = ((d.x - a.x) * vy - (d.y - a.y) * vx) / det
      if (t < 1) continue // hai cạnh kề không gặp nhau phía ngoài
      const x = a.x + ux * t, y = a.y + uy * t
      const add = Math.abs((c.x - b.x) * (y - b.y) - (c.y - b.y) * (x - b.x)) / 2
      if (!best || add < best.add) best = { i, x, y, add }
    }
    if (!best) return null
    p[best.i] = { x: best.x, y: best.y }
    p.splice((best.i + 1) % p.length, 1)
  }
  return Math.abs(area(p)) < full * 1.16 ? p : null
}

const mean = (d, W, H, x, y) => {
  if (x < 0 || y < 0 || x > W - 1.001 || y > H - 1.001) return -1
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0
  return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + W] * (1 - fx) + d[i + W + 1] * fx) * fy
}

/**
 * Bám sát mép giấy. Trên mỗi cạnh lấy nhiều lát cắt vuông góc, tìm chỗ sáng tối đổi mạnh nhất trong ±R,
 * khớp đường thẳng bỏ điểm lệch, rồi giao các đường ra góc dưới một pixel.
 * fit = tỷ lệ lát cắt khớp của cạnh yếu nhất.
 */
export function refine(raw, planes, W, H, R, { inset = 0, min = 5, span = 1 } = {}) {
  const q = area(raw) > 0 ? raw : [...raw].reverse()
  const lines = []
  let fit = 1
  const len2 = 2 * R + 1, g = buf('g' + len2, Float32Array, len2)
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len < 12) return null
    const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len, nx = -ty, ny = tx
    const S = [], O = []
    let total = 0
    const count = 44
    for (let k = 0; k < count; k++) {
      const s = len * (0.05 + (0.9 * k) / (count - 1)), px = a.x + tx * s, py = a.y + ty * s
      let any = false
      for (let r = -R; r <= R; r++) {
        let v = 0
        for (const [d, weight] of planes) {
          let e = 0
          for (let t = -span; t <= span; t++) {
            const x = px + nx * r + tx * t * 1.5, y = py + ny * r + ty * t * 1.5
            const u = mean(d, W, H, x - nx, y - ny), w = mean(d, W, H, x + nx, y + ny)
            if (u < 0 || w < 0) { e = 0; break }
            any = true; e += w - u
          }
          v = Math.max(v, (Math.abs(e) / (2 * span + 1)) * weight)
        }
        g[r + R] = v
      }
      if (!any) continue // mép nằm ngoài khung hình
      total++
      let top = min, at = -1
      for (let r = 1; r < len2 - 1; r++) { const v = g[r] * (1 - (0.35 * Math.abs(r - R)) / R); if (v > top && g[r] >= g[r - 1] && g[r] >= g[r + 1]) { top = v; at = r } }
      if (at < 0) continue
      const den = g[at - 1] - 2 * g[at] + g[at + 1]
      S.push(s); O.push(at - R + (den ? (0.5 * (g[at - 1] - g[at + 1])) / den : 0))
    }
    // Đường thẳng được nhiều lát cắt đồng ý nhất, rồi bình phương tối thiểu trên các lát đó
    let m = 0, c = 0, votes = 0
    const tol = Math.max(0.7, R * 0.13)
    for (let u = 0; u < S.length; u += 2) for (let w = u + 6; w < S.length; w += 5) {
      const mm = (O[w] - O[u]) / (S[w] - S[u]), cc = O[u] - mm * S[u]
      let n = 0
      for (let z = 0; z < S.length; z++) if (Math.abs(O[z] - mm * S[z] - cc) < tol) n++
      if (n > votes) { votes = n; m = mm; c = cc }
    }
    if (votes >= 6) for (let pass = 0; pass < 2; pass++) {
      let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0
      for (let z = 0; z < S.length; z++) if (Math.abs(O[z] - m * S[z] - c) < tol) { n++; sx += S[z]; sy += O[z]; sxx += S[z] * S[z]; sxy += S[z] * O[z] }
      const den = n * sxx - sx * sx
      if (n < 4 || !den) break
      m = (n * sxy - sx * sy) / den; c = (sy - m * sx) / n
    }
    fit = Math.min(fit, total > 8 ? votes / total : 0.3)
    if (votes < 6) { m = 0; c = 0 }
    c += inset
    lines.push([a.x + nx * c, a.y + ny * c, tx + nx * m, ty + ny * m])
  }
  const out = lines.map((l, i) => {
    const k = lines[(i + 3) % 4], det = k[2] * l[3] - k[3] * l[2]
    const t = Math.abs(det) < 1e-3 ? 0 : ((l[0] - k[0]) * l[3] - (l[1] - k[1]) * l[2]) / det
    return { x: k[0] + k[2] * t, y: k[1] + k[3] * t }
  })
  const moved = Math.max(...out.map((p, i) => Math.hypot(p.x - q[i].x, p.y - q[i].y)))
  return { quad: out, fit, moved }
}

/** Điểm của một khung: cạnh có nằm trên mép thật không, lớn hay nhỏ, có giống tờ giấy không. */
function rate(q, mag, thr, W, H) {
  const a = Math.abs(area(q)) / (W * H)
  if (a < 0.07 || a > 0.985) return 0
  let worst = 1, sum = 0
  const side = []
  for (let i = 0; i < 4; i++) {
    const o = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4]
    const l1 = Math.hypot(o.x - b.x, o.y - b.y), l2 = Math.hypot(c.x - b.x, c.y - b.y)
    if (l1 < 20 || l2 < 20 || Math.abs(((o.x - b.x) * (c.x - b.x) + (o.y - b.y) * (c.y - b.y)) / (l1 * l2)) > 0.64) return 0 // góc 50°–130°
    side.push(l2)
    const n = 40, nx = -(c.y - b.y) / l2, ny = (c.x - b.x) / l2
    let hit = 0
    for (let k = 1; k < n; k++) {
      const x = b.x + ((c.x - b.x) * k) / n, y = b.y + ((c.y - b.y) * k) / n
      if (x < 3 || y < 3 || x > W - 4 || y > H - 4) { hit += 0.45; continue }
      for (let r = -2; r <= 2; r++) if (mag[Math.round(y + ny * r) * W + Math.round(x + nx * r)] > thr) { hit++; break }
    }
    const s = hit / (n - 1)
    worst = Math.min(worst, s); sum += s / 4
  }
  if (worst < 0.35 || sum < 0.6) return 0
  // A3, A4, A5 cùng tỷ lệ √2: cộng điểm nhẹ cho khung có dáng giấy khổ A
  const w = side[0] + side[2], h = side[1] + side[3], ratio = Math.max(w, h) / Math.min(w, h)
  const sheet = Math.max(0, 1 - Math.abs(ratio - Math.SQRT2) / 0.5)
  return sum * (0.5 + worst / 2) * Math.pow(a, 0.4) * (1 + 0.12 * sheet)
}

/**
 * Dò từ đầu. Trả về { quad, score } hoặc null.
 * opts.fast: dừng ngay khi đã có khung đủ tốt. opts.part 'edges' | 'tones': chỉ làm một nửa các phép thử,
 * để khung hình chưa có giấy cũng xong nhanh (nửa còn lại dành cho khung hình kế tiếp).
 */
export function detectQuad(rgba, W, H, opts = {}) {
  const n = W * H
  const gray = toGray(rgba, n, buf('gray', Uint8Array, n)), sat = toSat(rgba, n, buf('sat', Uint8Array, n))
  const t1 = buf('t1', Uint8Array, n), t2 = buf('t2', Uint8Array, n), t3 = buf('t3', Uint8Array, n)
  // đóng hình thái: chữ và đường kẻ trên giấy biến mất, chỉ còn mép lớn
  const r = Math.max(2, Math.round(Math.max(W, H) / 110))
  extreme(extreme(gray, W, H, r, 1, t1, t2), W, H, r, -1, t3, t2)
  const smooth = blur(t3, W, H, buf('smooth', Uint8Array, n), t2)
  const satS = blur(sat, W, H, buf('satS', Uint8Array, n), t2)
  const mag = buf('mag', Uint8Array, n)
  mag.fill(0)
  addGradient(smooth, W, H, 1, mag); addGradient(satS, W, H, 0.6, mag)

  const mask = buf('mask', Uint8Array, n)
  let best = null
  const consider = (hull) => {
    const q = quadOf(hull)
    if (!q) return
    const f = refine(q, [[smooth, 1], [satS, 0.5]], W, H, 6, { min: 4 })
    for (const c of f && f.moved < 14 ? [f.quad, q] : [q]) {
      const s = rate(c, mag, 9, W, H)
      if (s && (!best || s > best.score)) best = { quad: c, score: s }
    }
  }
  const minBox = n * 0.08
  for (const thr of opts.part === 'tones' ? [] : [30, 14, 7]) {
    for (let i = 0; i < n; i++) mask[i] = mag[i] > thr ? 1 : 0
    hulls(mask, 0, W, H, minBox, consider)
    if (thr > 7) hulls(mask, 1, W, H, minBox, consider)
    if (best && best.score > 0.62 && opts.fast) break
  }
  if (opts.part !== 'edges' && !(best && best.score > 0.62 && opts.fast)) {
    const tg = otsu(smooth, n), ts = otsu(satS, n)
    // Ánh sáng lệch làm một ngưỡng cắt đôi tờ giấy: thử thêm ngưỡng riêng trong vùng tối và vùng sáng
    for (const t of [tg, otsu(smooth, n, 0, tg), otsu(smooth, n, tg + 1, 255)]) {
      for (let i = 0; i < n; i++) mask[i] = smooth[i] > t ? 1 : 0
      hulls(mask, 1, W, H, minBox, consider)
    }
    for (let i = 0; i < n; i++) mask[i] = satS[i] <= ts ? 1 : 0
    hulls(mask, 1, W, H, minBox, consider)
  }
  if (!best) return null
  const f = refine(best.quad, [[gray, 1], [satS, 0.5]], W, H, 4)
  if (f && f.fit > 0.4 && f.moved < 8) best.quad = f.quad
  return best
}

/** Bám theo khung của hình trước: chỉ xét dải hẹp quanh 4 cạnh nên nhanh hơn dò lại rất nhiều. */
export function trackQuad(rgba, W, H, prev) {
  const n = W * H, gray = toGray(rgba, n, buf('gray', Uint8Array, n))
  const smooth = blur(gray, W, H, buf('smooth', Uint8Array, n), buf('t2', Uint8Array, n))
  const wide = refine(prev, [[smooth, 1]], W, H, 9)
  if (!wide || wide.fit < 0.55 || wide.moved > 22) return null
  const fine = refine(wide.quad, [[gray, 1]], W, H, 4)
  if (!fine || fine.fit < 0.6 || fine.moved > 6) return null
  const a = Math.abs(area(fine.quad)) / n
  return a > 0.07 ? { quad: fine.quad, score: fine.fit } : null
}

/** Chỉnh lại góc trên ảnh lớn: sai số còn khoảng một pixel của ảnh chụp. */
export function polishQuad(rgba, W, H, quad, inset = 0) {
  const n = W * H, gray = toGray(rgba, n, new Uint8Array(n))
  const smooth = blur(gray, W, H, new Uint8Array(n), new Uint8Array(n))
  const R = Math.max(6, Math.round(Math.max(W, H) / 170))
  const f = refine(quad, [[smooth, 1]], W, H, R, { span: 3, inset })
  return f && f.fit > 0.45 && f.moved < R * 2 ? f.quad : null
}
