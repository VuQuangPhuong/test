import test from 'node:test'
import assert from 'node:assert/strict'
import * as g from '../src/lib/geometry.js'

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`)
const q = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.1 }, { x: 0.9, y: 0.95 }, { x: 0.05, y: 0.85 }]

test('orderQuad trả đúng thứ tự góc với mọi hoán vị', () => {
  const idx = [[2, 0, 3, 1], [3, 2, 1, 0], [1, 3, 0, 2]]
  for (const p of idx) assert.deepEqual(g.orderQuad(p.map((i) => q[i])), q)
})
test('đổi góc sang khung nhìn đã quay rồi đổi lại thì như cũ', () => {
  for (const t of [0, 1, 2, 3]) {
    const view = g.cornersToView(q, t), back = g.cornersFromView(view, t)
    back.forEach((p, i) => { near(p.x, q[i].x); near(p.y, q[i].y) })
    assert.deepEqual(g.orderQuad(view), view) // vẫn là trên-trái trước
  }
})
test('estimateAspect khôi phục tỷ lệ A4 từ ảnh chụp phối cảnh', () => {
  // chiếu tờ A4 qua máy ảnh có tiêu cự f, nghiêng 35° và xoay 10°
  const f = 1900, W = 1500, H = 2000, a = 35 * Math.PI / 180, r = 10 * Math.PI / 180
  const c = [[-105, -148.5], [105, -148.5], [105, 148.5], [-105, 148.5]].map(([x, y]) => {
    const X = x * Math.cos(r) - y * Math.sin(r), Y = x * Math.sin(r) + y * Math.cos(r)
    const Z = 420 - Y * Math.sin(a)
    return { x: (f * X / Z + W / 2) / W, y: (f * Y * Math.cos(a) / Z + H / 2) / H }
  })
  near(g.estimateAspect(c, W, H), 210 / 297, 0.01)
})
test('outputSize tôn trọng tỷ lệ chọn và giới hạn cạnh', () => {
  const s = g.outputSize(q, 1500, 2000, 85.6 / 53.98, 1000)
  assert.equal(Math.max(s.w, s.h), 1000); near(Math.max(s.w / s.h, s.h / s.w), 85.6 / 53.98, 0.01)
  assert.deepEqual(g.outputSize(g.FULL, 800, 800, null), { w: 800, h: 800 })
})
test('kéo khung giữ tỷ lệ, không ra ngoài ảnh', () => {
  const W = 1500, H = 2000, asp = 1.5
  let r = g.centeredRect(W, H, asp)
  near((r.w * W) / (r.h * H), asp, 1e-9)
  for (const i of [0, 1, 2, 3]) for (const p of [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0.5, y: 0.02 }, { x: 0.3, y: 0.7 }]) {
    const n = g.resizeRect(r, i, p, asp, W, H)
    near((n.w * W) / (n.h * H), asp, 1e-6)
    assert.ok(n.x >= -1e-9 && n.y >= -1e-9 && n.x + n.w <= 1 + 1e-9 && n.y + n.h <= 1 + 1e-9)
  }
})
test('chữ ký quay 4 lần hoặc lật 2 lần thì về chỗ cũ', () => {
  const m = { cx: 0.7, cy: 0.85, size: 0.2, angle: 15 }
  let r = m; for (let i = 0; i < 4; i++) r = g.rotateMark(r, 1)
  near(r.cx, m.cx); near(r.cy, m.cy); assert.equal(r.angle, 15)
  const f = g.flipMark(g.flipMark(m, 'h'), 'h'); near(f.cx, m.cx); assert.equal(f.angle, 15)
})
