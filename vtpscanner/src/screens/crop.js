import { h, icon, iconBtn, toolBtn, pop, toast, chips, drag, busy } from '../ui.js'
import { loadImage, drawScaled, makeCanvas, detectCorners, freeCanvas } from '../lib/vision.js'
import { RATIOS, ratioValue, FULL, cornersToView, cornersFromView, orderQuad, isConvex, centeredRect, resizeRect, rectToCorners, cornersToRect, estimateAspect, clamp } from '../lib/geometry.js'

/** Màn hình cắt. simple: chỉ khung chữ nhật tự do. page: { corners, mode, ratio, turns }. onDone nhận { corners, mode, ratio }. */
export function cropScreen(layer, { blob, canvas: given, page, onDone, title = 'Cắt trang', simple = false }) {
  let view, W, H, { mode, ratio, turns } = page
  let quad, rect, portrait = true
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.innerHTML = '<path class="shade" fill-rule="evenodd"/><polygon class="edge"/><path class="grid"/>'
  const [shade, edge, gridLines] = svg.children
  const box = h('div', { class: 'crop-box' })
  const stage = h('div', { class: 'stage dark' }, box)
  const loupe = h('canvas', { class: 'loupe', hidden: true, 'aria-hidden': 'true' })
  loupe.width = loupe.height = 240
  const handles = [0, 1, 2, 3].map((i) => h('button', { type: 'button', class: 'corner c' + i, 'aria-label': ['Góc trên trái', 'Góc trên phải', 'Góc dưới phải', 'Góc dưới trái'][i] }))
  const mids = [0, 1, 2, 3].map((i) => h('button', { type: 'button', class: 'mid m' + (i % 2), 'aria-label': ['Cạnh trên', 'Cạnh phải', 'Cạnh dưới', 'Cạnh trái'][i] }))
  const body = h('div', { class: 'crop-body' })

  const seg = h('div', { class: 'segment', role: 'group', 'aria-label': 'Kiểu cắt' })
  const drawSeg = () => seg.replaceChildren(...[['quad', 'Nắn phẳng 4 góc'], ['rect', 'Khung chữ nhật']].map(([id, label]) =>
    h('button', { type: 'button', 'aria-pressed': String(mode === id), onClick: () => { if (mode === id) return; mode = id; if (id === 'rect') newRect(); drawSeg(); paint() } }, label)))
  const ratioChips = chips(RATIOS.map((r) => (r.id === 'auto' ? { ...r, label: 'Tự do' } : r)), ratio, (id) => {
    if (id === ratio && id !== 'auto' && mode === 'rect') portrait = !portrait
    ratio = id
    if (mode === 'rect' && id !== 'auto') newRect()
    paint()
  }, 'Tỷ lệ khung')
  const note = h('p', { class: 'note' })

  const aspect = () => { const v = ratioValue(ratio); return v ? (portrait ? 1 / v : v) : null }
  const newRect = () => { rect = centeredRect(W, H, aspect()) }
  const corners = () => (mode === 'rect' ? rectToCorners(rect) : quad)

  async function init() {
    await busy('Đang mở ảnh…', async () => {
      const img = given ?? (await loadImage(blob))
      const flat = drawScaled(img, img.naturalWidth ?? img.width, img.naturalHeight ?? img.height, 1800)
      if (turns) {
        view = turns % 2 ? makeCanvas(flat.height, flat.width) : makeCanvas(flat.width, flat.height)
        const g = view.getContext('2d')
        g.translate(view.width / 2, view.height / 2); g.rotate((turns * Math.PI) / 2); g.drawImage(flat, -flat.width / 2, -flat.height / 2)
        freeCanvas(flat)
      } else view = flat
      W = view.width; H = view.height
      quad = cornersToView(page.corners, turns)
      rect = cornersToRect(quad)
      portrait = estimateAspect(quad, W, H) < 1
      box.replaceChildren(view, svg, body, ...mids, ...handles)
      drawSeg(); fit()
    })
    if (!view) pop(layer)
  }
  function fit() {
    if (!view || !stage.clientWidth) return
    const k = Math.min((stage.clientWidth - 48) / W, (stage.clientHeight - 48) / H)
    box.style.width = W * k + 'px'; box.style.height = H * k + 'px'
    paint()
  }
  const ro = new ResizeObserver(fit); ro.observe(stage)

  function paint() {
    if (!view) return
    const c = corners(), bw = box.clientWidth, bh = box.clientHeight
    svg.setAttribute('viewBox', `0 0 ${bw} ${bh}`)
    const p = c.map((q) => [q.x * bw, q.y * bh])
    const path = p.map((q) => q.join(',')).join(' ')
    shade.setAttribute('d', `M0 0H${bw}V${bh}H0Z M${p.map((q) => q.join(' ')).join('L')}Z`)
    edge.setAttribute('points', path)
    edge.classList.toggle('bad', !isConvex(c))
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    gridLines.setAttribute('d', [1 / 3, 2 / 3].flatMap((t) => [[mix(p[0], p[1], t), mix(p[3], p[2], t)], [mix(p[0], p[3], t), mix(p[1], p[2], t)]]).map(([a, b]) => `M${a}L${b}`).join(''))
    handles.forEach((el, i) => { el.style.left = p[i][0] + 'px'; el.style.top = p[i][1] + 'px' })
    mids.forEach((el, i) => {
      el.hidden = mode === 'rect' && !!aspect()
      const a = p[i], b = p[(i + 1) % 4]
      el.style.left = (a[0] + b[0]) / 2 + 'px'; el.style.top = (a[1] + b[1]) / 2 + 'px'
      el.style.setProperty('--a', Math.atan2(b[1] - a[1], b[0] - a[0]) + 'rad')
    })
    body.hidden = mode !== 'rect'
    Object.assign(body.style, { left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.w * 100 + '%', height: rect.h * 100 + '%' })
    note.textContent = mode === 'rect' ? (ratio === 'auto' ? 'Kéo góc hoặc cạnh để chọn vùng giữ lại.' : 'Bấm lại tỷ lệ để đổi khung dọc hoặc ngang.') : ratio === 'auto' ? 'Kéo 4 góc trùng với 4 góc tờ giấy.' : `Kết quả được nắn về đúng tỷ lệ ${RATIOS.find((r) => r.id === ratio).label}.`
  }
  const at = (e) => { const r = box.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }
  const inside = (p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) })
  function zoom(p) {
    const g = loupe.getContext('2d'), span = Math.max(W, H) * 0.11
    g.fillStyle = '#10131f'; g.fillRect(0, 0, 240, 240)
    g.drawImage(view, p.x * W - span / 2, p.y * H - span / 2, span, span, 0, 0, 240, 240)
    g.strokeStyle = '#D3242F'; g.lineWidth = 3
    g.beginPath(); g.moveTo(120, 84); g.lineTo(120, 156); g.moveTo(84, 120); g.lineTo(156, 120); g.stroke()
    loupe.classList.toggle('right', p.x < 0.5); loupe.hidden = false
  }
  const endZoom = () => { loupe.hidden = true }
  let off
  handles.forEach((el, i) => {
    drag(el, {
      start: (e) => { const p = at(e), c = corners()[i]; off = { x: c.x - p.x, y: c.y - p.y } },
      move: (e) => {
        const p = at(e), t = inside({ x: p.x + off.x, y: p.y + off.y })
        if (mode === 'rect') rect = resizeRect(rect, i, t, aspect(), W, H); else quad = quad.map((q, k) => (k === i ? t : q))
        paint(); zoom(corners()[i])
      }, end: endZoom,
    })
    el.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!d) return
      e.preventDefault()
      const c = corners()[i], t = inside({ x: c.x + d[0] * 0.005, y: c.y + d[1] * 0.005 })
      if (mode === 'rect') rect = resizeRect(rect, i, t, aspect(), W, H); else quad = quad.map((q, k) => (k === i ? t : q))
      paint()
    })
  })
  mids.forEach((el, i) => {
    let from, base
    drag(el, {
      start: (e) => { from = at(e); base = corners() },
      move: (e) => {
        const p = at(e), d = { x: p.x - from.x, y: p.y - from.y }, j = (i + 1) % 4
        if (mode === 'rect') {
          const t = inside({ x: base[i].x + (i % 2 ? d.x : 0), y: base[i].y + (i % 2 ? 0 : d.y) })
          rect = resizeRect(cornersToRect(base), i, t, null, W, H)
        } else quad = base.map((q, k) => (k === i || k === j ? inside({ x: q.x + d.x, y: q.y + d.y }) : q))
        paint()
      },
    })
  })
  let grab
  drag(body, {
    start: (e) => { grab = { p: at(e), r: rect } },
    move: (e) => { const p = at(e); rect = { ...rect, x: clamp(grab.r.x + p.x - grab.p.x, 0, 1 - rect.w), y: clamp(grab.r.y + p.y - grab.p.y, 0, 1 - rect.h) }; paint() },
  })

  async function auto() {
    const hit = await busy('Đang tìm mép giấy…', () => detectCorners(view, W, H, 560).then((x) => x ?? false))
    if (hit === undefined) return
    if (!hit) return toast('Không thấy mép giấy rõ ràng. Hãy kéo 4 góc bằng tay.', true)
    mode = 'quad'; quad = orderQuad(hit.corners); drawSeg(); paint()
  }
  function full() { if (mode === 'rect') { ratio = 'auto'; ratioChips.set('auto'); rect = { x: 0, y: 0, w: 1, h: 1 } } else quad = FULL.map((p) => ({ ...p })); paint() }
  function done() {
    const c = corners()
    if (!isConvex(c)) return toast('4 góc đang bắt chéo nhau. Hãy kéo lại cho đúng.', true)
    const result = { corners: cornersFromView(c, turns), mode, ratio }
    pop(layer)
    onDone(result)
  }
  layer.onShow = () => { if (!view) init() }
  layer.onClose = () => { ro.disconnect(); if (view) freeCanvas(view) }
  return h('main', { class: 'screen dark' }, h('header', { class: 'bar' }, iconBtn('close', 'Bỏ qua thay đổi', () => pop(layer)), h('h1', {}, title), h('button', { type: 'button', class: 'btn primary', onClick: done }, 'Cắt')),
    stage, loupe, h('div', { class: 'panel' }, !simple && seg, !simple && ratioChips, note),
    !simple && h('nav', { class: 'dock tools' }, toolBtn('auto', 'Tìm mép giấy', auto), toolBtn('full', 'Lấy cả ảnh', full)))
}
