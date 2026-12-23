import { h, icon, iconBtn, push, pop, toast, busy, menu, confirmBox, setImage, pickFiles, drag, chips } from '../ui.js'
import { listSigns, addSign, deleteSign } from '../lib/store.js'
import { extractInk, loadImage, drawScaled, makeCanvas, toBlob, freeCanvas } from '../lib/vision.js'
import { FULL } from '../lib/geometry.js'
import { cameraScreen } from './camera.js'
import { cropScreen } from './crop.js'

const INKS = [{ id: 'blue', label: 'Mực xanh', rgb: [24, 48, 160] }, { id: 'black', label: 'Mực đen', rgb: [18, 20, 30] }]
const rgb = (id) => INKS.find((i) => i.id === id).rgb

/** Kho chữ ký. Có onPick thì chạm vào chữ ký để chèn vào trang. */
export function signsScreen(layer, onPick) {
  const list = h('ul', { class: 'signs' })
  async function refresh() {
    const signs = await listSigns()
    list.querySelectorAll('img').forEach((i) => setImage(i, null))
    list.replaceChildren(...signs.map((s) => {
      const img = h('img', { alt: 'Chữ ký đã lưu' })
      setImage(img, s.image)
      return h('li', {}, onPick ? h('button', { type: 'button', class: 'sign-pick', 'aria-label': 'Chèn chữ ký này', onClick: () => { pop(layer); onPick(s.image) } }, img) : h('div', { class: 'sign-pick' }, img),
        iconBtn('trash', 'Xoá chữ ký', async () => { if (await confirmBox('Xoá chữ ký?', 'Chữ ký đã đặt trên các trang vẫn được giữ.', 'Xoá')) { await deleteSign(s.id); refresh() } }))
    }))
    if (!signs.length) list.append(h('li', { class: 'empty' }, h('p', { class: 'lead' }, 'Chưa có chữ ký nào'), h('p', {}, 'Ký bằng ngón tay, hoặc chụp chữ ký trên giấy trắng để ứng dụng tách nét mực ra khỏi nền.')))
  }
  const draw = () => push((l) => drawScreen(l, saved))
  const saved = async (blob) => { const s = await addSign(blob); if (onPick) { pop(layer); onPick(s.image) } else { refresh(); toast('Đã lưu chữ ký') } }
  async function scan() {
    const how = await menu('Quét chữ ký trên giấy', [{ id: 'cam', icon: 'camera', label: 'Chụp bằng máy ảnh' }, { id: 'img', icon: 'image', label: 'Lấy từ ảnh trong máy' }])
    if (how === 'cam') push((l) => cameraScreen(l, { onPhoto: cut }))
    if (how === 'img') {
      const [file] = await pickFiles()
      if (!file) return
      const c = await busy('Đang mở ảnh…', async () => { const i = await loadImage(file); return drawScaled(i, i.naturalWidth, i.naturalHeight, 3000) })
      if (c) cut(c)
    }
  }
  const cut = (canvas) => push((l) => cropScreen(l, { canvas, title: 'Khoanh chữ ký', simple: true, page: { corners: FULL.map((p) => ({ x: 0.1 + p.x * 0.8, y: 0.3 + p.y * 0.4 })), mode: 'rect', ratio: 'auto', turns: 0 }, onDone: ({ corners: c }) => push((k) => inkScreen(k, canvas, c, saved)) }))
  layer.onShow = refresh
  layer.onClose = () => list.querySelectorAll('img').forEach((i) => setImage(i, null))
  return h('main', { class: 'screen' }, h('header', { class: 'bar' }, iconBtn('back', 'Quay lại', () => pop(layer)), h('h1', {}, onPick ? 'Chọn chữ ký' : 'Chữ ký')), h('div', { class: 'content' }, list),
    h('nav', { class: 'dock' }, h('button', { type: 'button', class: 'btn', onClick: scan }, icon('camera', 20), 'Quét từ giấy'), h('button', { type: 'button', class: 'btn primary', onClick: draw }, icon('sign', 20), 'Ký tay')))
}

/** Xem trước nét mực đã tách, chọn màu rồi lưu. */
function inkScreen(layer, canvas, corners, onSave) {
  let ink = 'blue', blob
  const img = h('img', { alt: 'Chữ ký đã tách nền' })
  const save = h('button', { type: 'button', class: 'btn primary', disabled: true, onClick: () => { pop(layer); onSave(blob) } }, 'Lưu')
  async function run() {
    blob = await busy('Đang tách nét mực…', async () => {
      const [a, , b] = corners, w = (b.x - a.x) * canvas.width, hh = (b.y - a.y) * canvas.height, k = Math.min(1, 1400 / Math.max(w, hh))
      const c = makeCanvas(w * k, hh * k)
      c.getContext('2d').drawImage(canvas, a.x * canvas.width, a.y * canvas.height, w, hh, 0, 0, c.width, c.height)
      try { return await extractInk(c, rgb(ink)) } finally { freeCanvas(c) }
    })
    if (!blob) return pop(layer)
    setImage(img, blob); save.disabled = false
  }
  layer.onShow = () => { if (!blob) run() }
  layer.onClose = () => { setImage(img, null); freeCanvas(canvas) }
  return h('main', { class: 'screen' }, h('header', { class: 'bar' }, iconBtn('close', 'Bỏ', () => pop(layer)), h('h1', {}, 'Chữ ký đã tách nền'), save),
    h('div', { class: 'content center' }, h('div', { class: 'sign-preview' }, img), chips(INKS, ink, (id) => { ink = id; run() }, 'Màu mực')))
}

/** Bảng ký tay: nét to nhỏ theo tốc độ, xuất PNG cắt sát, nền trong suốt. */
function drawScreen(layer, onSave) {
  let ink = 'blue', strokes = [], cur = null
  const pad = h('canvas', { class: 'pad', 'aria-label': 'Vùng ký tay' })
  const undo = iconBtn('undo', 'Bỏ nét cuối', () => { strokes.pop(); paint() }, { disabled: true })
  const save = h('button', { type: 'button', class: 'btn primary', disabled: true, onClick: finish }, 'Lưu')
  function trace(g, s, dx, dy, k) {
    g.strokeStyle = g.fillStyle = `rgb(${rgb(ink)})`; g.lineCap = g.lineJoin = 'round'
    const p = s.map((q) => ({ x: (q.x - dx) * k, y: (q.y - dy) * k, w: q.w * k }))
    if (p.length === 1) { g.beginPath(); g.arc(p[0].x, p[0].y, p[0].w * 0.7, 0, 7); g.fill() }
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], z = p[i - 2] ?? a
      g.beginPath(); g.lineWidth = (a.w + b.w) / 2
      g.moveTo((z.x + a.x) / 2, (z.y + a.y) / 2); g.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2)
      if (i === p.length - 1) g.lineTo(b.x, b.y)
      g.stroke()
    }
  }
  function paint() {
    const r = devicePixelRatio || 1, w = pad.clientWidth, hh = pad.clientHeight
    if (pad.width !== Math.round(w * r)) { pad.width = Math.round(w * r); pad.height = Math.round(hh * r) }
    const g = pad.getContext('2d')
    g.clearRect(0, 0, pad.width, pad.height)
    for (const s of cur ? [...strokes, cur] : strokes) trace(g, s, 0, 0, r)
    undo.disabled = save.disabled = !strokes.length
  }
  const pt = (e) => {
    const r = pad.getBoundingClientRect(), p = { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }
    const q = cur?.at(-1)
    const v = q ? Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, p.t - q.t) : 0
    const w = Math.max(1.4, 4.2 - v * 1.6)
    return { ...p, w: q ? q.w * 0.7 + w * 0.3 : 3 }
  }
  drag(pad, {
    start: (e) => { cur = null; cur = [pt(e)]; paint() },
    move: (e) => { for (const ev of e.getCoalescedEvents?.() ?? [e]) { const p = pt(ev), q = cur.at(-1); if (Math.hypot(p.x - q.x, p.y - q.y) > 1) cur.push(p) } paint() },
    end: () => { strokes.push(cur); cur = null; paint() },
  })
  async function finish() {
    const all = strokes.flat(), m = 6, k = 4
    const x0 = Math.min(...all.map((p) => p.x)) - m, y0 = Math.min(...all.map((p) => p.y)) - m
    const c = makeCanvas((Math.max(...all.map((p) => p.x)) + m - x0) * k, (Math.max(...all.map((p) => p.y)) + m - y0) * k)
    for (const s of strokes) trace(c.getContext('2d'), s, x0, y0, k)
    const blob = await toBlob(c, 'image/png')
    freeCanvas(c); pop(layer); onSave(blob)
  }
  const ro = new ResizeObserver(() => { pad.width = 0; paint() })
  ro.observe(pad)
  layer.onClose = () => ro.disconnect()
  return h('main', { class: 'screen' }, h('header', { class: 'bar' }, iconBtn('close', 'Bỏ', () => pop(layer)), h('h1', {}, 'Ký tay'), save),
    h('div', { class: 'content center' }, h('div', { class: 'pad-box' }, pad), h('p', { class: 'note' }, 'Xoay ngang điện thoại để ký rộng hơn.')),
    h('nav', { class: 'dock' }, chips(INKS, ink, (id) => { ink = id; paint() }, 'Màu mực'), undo))
}
