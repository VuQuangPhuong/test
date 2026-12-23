// Hình học thuần: không đụng DOM, kiểm thử được bằng node.
// Góc luôn theo thứ tự [trên-trái, trên-phải, dưới-phải, dưới-trái], toạ độ chuẩn hoá 0..1.

export const FULL = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]

/** Tỷ lệ cạnh dài / cạnh ngắn */
export const RATIOS = [
  { id: 'auto', label: 'Tự động', value: null },
  { id: 'a4', label: 'A4', value: 297 / 210 },
  { id: 'letter', label: 'Letter', value: 11 / 8.5 },
  { id: 'card', label: 'Thẻ CCCD', value: 85.6 / 53.98 },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '4:3', label: '4:3', value: 4 / 3 },
  { id: '3:2', label: '3:2', value: 3 / 2 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
]
export const ratioValue = (id) => RATIOS.find((r) => r.id === id)?.value ?? null

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const mod = (n, m) => ((n % m) + m) % m

export function orderQuad(pts) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4
  // chiều kim đồng hồ trên màn hình (trục y hướng xuống)
  const s = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let k = 0
  for (let i = 1; i < 4; i++) if (s[i].x + s[i].y < s[k].x + s[k].y) k = i
  return [0, 1, 2, 3].map((i) => s[(k + i) % 4])
}

export function isConvex(q) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-6) return false
    if (sign && Math.sign(cross) !== sign) return false
    sign = Math.sign(cross)
  }
  return true
}

/**
 * Tỷ lệ rộng/cao thật của tờ giấy chụp nghiêng (Zhang & He, "Whiteboard scanning").
 * Giả định tâm quang học nằm giữa ảnh; nếu kết quả vô lý thì dùng độ dài cạnh.
 */
export function estimateAspect(corners, imgW, imgH) {
  const [tl, tr, br, bl] = corners.map((p) => ({ x: p.x * imgW, y: p.y * imgH }))
  const simple = Math.max(dist(tl, tr), dist(bl, br)) / Math.max(dist(tl, bl), dist(tr, br))
  const u0 = imgW / 2, v0 = imgH / 2
  const v = (p) => [p.x - u0, p.y - v0, 1]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const [m1, m2, m3, m4] = [v(tl), v(tr), v(bl), v(br)]
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3)
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2)
  const n2 = m2.map((c, i) => k2 * c - m1[i])
  const n3 = m3.map((c, i) => k3 * c - m1[i])
  if (Math.abs(n2[2]) < 1e-3 || Math.abs(n3[2]) < 1e-3) return simple
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2])
  const diag2 = imgW * imgW + imgH * imgH
  if (!(f2 > diag2 * 0.15 && f2 < diag2 * 9)) return simple
  const len = (n) => (n[0] * n[0] + n[1] * n[1]) / f2 + n[2] * n[2]
  const r = Math.sqrt(len(n2) / len(n3))
  return Number.isFinite(r) && r / simple < 1.7 && r / simple > 0.58 ? r : simple
}

/** Kích thước ảnh sau khi nắn phẳng; `ratio` là cạnh dài/cạnh ngắn hoặc null. */
export function outputSize(corners, imgW, imgH, ratio, maxSide = Infinity) {
  const p = corners.map((c) => ({ x: c.x * imgW, y: c.y * imgH }))
  let aspect = estimateAspect(corners, imgW, imgH)
  if (ratio) {
    aspect = aspect >= 1 ? ratio : 1 / ratio
  } else {
    // sát khổ A4 thì lấy đúng A4 để ghép và in không bị lệch
    const a4 = 297 / 210
    const long = Math.max(aspect, 1 / aspect)
    if (Math.abs(long / a4 - 1) < 0.035) aspect = aspect >= 1 ? a4 : 1 / a4
  }
  const w0 = Math.max(dist(p[0], p[1]), dist(p[3], p[2]))
  const h0 = Math.max(dist(p[0], p[3]), dist(p[1], p[2]))
  let w = Math.max(w0, h0 * aspect)
  let h = w / aspect
  const k = Math.min(1, maxSide / Math.max(w, h))
  return { w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)) }
}

/** Quay một điểm chuẩn hoá theo chiều kim đồng hồ `turns` lần 90°. */
export function rotatePoint(p, turns) {
  let { x, y } = p
  for (let i = 0; i < mod(turns, 4); i++) [x, y] = [1 - y, x]
  return { x, y }
}
/** Góc trong ảnh gốc → góc khi hiển thị ảnh đã quay (vẫn giữ thứ tự tl,tr,br,bl). */
export const cornersToView = (c, turns) => [0, 1, 2, 3].map((i) => rotatePoint(c[mod(i - turns, 4)], turns))
export const cornersFromView = (c, turns) => [0, 1, 2, 3].map((i) => rotatePoint(c[mod(i + turns, 4)], -turns))

/** Chữ ký đi theo trang khi quay/lật; hình chữ ký không bao giờ bị soi gương. */
export const rotateMark = (m, turns) => {
  const p = rotatePoint({ x: m.cx, y: m.cy }, turns)
  return { ...m, cx: p.x, cy: p.y, angle: mod(m.angle + turns * 90, 360) }
}
export const flipMark = (m, axis) =>
  axis === 'h' ? { ...m, cx: 1 - m.cx, angle: mod(-m.angle, 360) } : { ...m, cy: 1 - m.cy, angle: mod(-m.angle, 360) }

/** Khung chữ nhật lớn nhất có tỷ lệ aspect (rộng/cao, theo pixel) nằm giữa ảnh. */
export function centeredRect(imgW, imgH, aspect, inset = 0.04) {
  if (!aspect) return { x: inset, y: inset, w: 1 - 2 * inset, h: 1 - 2 * inset }
  const maxW = imgW * (1 - 2 * inset), maxH = imgH * (1 - 2 * inset)
  const w = Math.min(maxW, maxH * aspect), h = w / aspect
  return { x: (1 - w / imgW) / 2, y: (1 - h / imgH) / 2, w: w / imgW, h: h / imgH }
}

/** Kéo góc `i` của khung tới `p`, góc đối diện đứng yên, giữ tỷ lệ nếu có. */
export function resizeRect(rect, i, p, aspect, imgW, imgH) {
  const min = 0.05
  const ax = i === 0 || i === 3 ? rect.x + rect.w : rect.x
  const ay = i === 0 || i === 1 ? rect.y + rect.h : rect.y
  const dirX = i === 0 || i === 3 ? -1 : 1
  const dirY = i === 0 || i === 1 ? -1 : 1
  const roomX = dirX < 0 ? ax : 1 - ax
  const roomY = dirY < 0 ? ay : 1 - ay
  let w = clamp((p.x - ax) * dirX, min, roomX)
  let h = clamp((p.y - ay) * dirY, min, roomY)
  if (aspect) {
    const toH = imgW / aspect / imgH // h chuẩn hoá = w chuẩn hoá * toH
    w = Math.max(w, h / toH)
    w = Math.min(w, roomX, roomY / toH)
    h = w * toH
  }
  return { x: dirX < 0 ? ax - w : ax, y: dirY < 0 ? ay - h : ay, w, h }
}
export const rectToCorners = (r) => [
  { x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h },
]
export function cornersToRect(c) {
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
export const maxMove = (a, b) => Math.max(...a.map((p, i) => dist(p, b[i])))
export { clamp, dist }
