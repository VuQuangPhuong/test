import { h, icon, iconBtn, toolBtn, push, pop, toast, busy, confirmBox, chips, setImage, drag } from '../ui.js'
import { getDoc, getPage, getOriginal, savePage, deletePages, deleteDoc } from '../lib/store.js'
import { renderPage, loadImage, freeCanvas } from '../lib/vision.js'
import { rotateMark, flipMark, clamp } from '../lib/geometry.js'
import { cropScreen } from './crop.js'
import { signsScreen } from './signs.js'

export const FILTERS = [
  { id: 'enhance', label: 'Làm rõ' }, { id: 'none', label: 'Ảnh gốc' }, { id: 'gray', label: 'Xám' }, { id: 'bw', label: 'Đen trắng' }]

export function pageScreen(layer, docId, startId) {
  let doc, page, original, undo = [], dirty = false, turn = 0, panel = null, active = -1
  const canvasBox = h('div', { class: 'sheet-canvas' })
  const marksBox = h('div', { class: 'marks' })
  const paper = h('div', { class: 'paper', onPointerdown: (e) => { if (e.target === paper || e.target.tagName === 'CANVAS') { active = -1; drawMarks() } } }, canvasBox, marksBox)
  const stage = h('div', { class: 'stage' }, paper)
  const panelBox = h('div', { class: 'panel', hidden: true })
  const pos = h('span', { class: 'pos', role: 'status' })
  const prevBtn = iconBtn('back', 'Trang trước', () => go(-1)), nextBtn = iconBtn('back', 'Trang sau', () => go(1), { class: 'mirror' })
  const undoBtn = iconBtn('undo', 'Hoàn tác', async () => { page = undo.pop(); active = -1; dirty = true; await show(); syncPanel() }, { disabled: true })
  const tools = h('nav', { class: 'dock tools scroll' },
    toolBtn('crop', 'Cắt', () => crop()), toolBtn('left', 'Xoay trái', () => rotate(3)), toolBtn('right', 'Xoay phải', () => rotate(1)),
    toolBtn('flipH', 'Lật ngang', () => flip('h')), toolBtn('flipV', 'Lật dọc', () => flip('v')),
    toolBtn('filter', 'Màu', () => togglePanel('filter')), toolBtn('sun', 'Sáng', () => togglePanel('light')),
    toolBtn('sign', 'Chữ ký', addSignature), toolBtn('trash', 'Xoá trang', remove, { class: 'danger' }))

  async function open(id) {
    await busy('Đang mở trang…', async () => {
      doc = await getDoc(docId)
      page = await getPage(id); original = await getOriginal(id)
      undo = []; dirty = false; active = -1
      const i = doc.pages.indexOf(id)
      pos.textContent = `${i + 1}/${doc.pages.length}`
      prevBtn.disabled = i <= 0; nextBtn.disabled = i >= doc.pages.length - 1
      await show(); syncPanel()
    })
  }
  async function show() {
    const mine = ++turn
    undoBtn.disabled = !undo.length
    const c = await renderPage({ ...page, marks: [] }, original, 1500)
    if (mine !== turn) return freeCanvas(c)
    canvasBox.querySelectorAll('canvas').forEach(freeCanvas)
    canvasBox.replaceChildren(c)
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Trang đang chỉnh')
    fit(); drawMarks()
  }
  function fit() {
    const c = canvasBox.firstChild
    if (!c || !stage.clientWidth) return
    const k = Math.min((stage.clientWidth - 32) / c.width, (stage.clientHeight - 32) / c.height)
    paper.style.width = c.width * k + 'px'; paper.style.height = c.height * k + 'px'
  }
  const ro = new ResizeObserver(() => { fit(); if (page) drawMarks() })
  ro.observe(stage)

  async function change(patch) {
    undo.push(page); if (undo.length > 30) undo.shift()
    page = { ...page, ...patch }; dirty = true
    try { await show() } catch (e) { page = undo.pop(); toast(e.message, true) }
  }
  async function flush() {
    if (!dirty) return
    await busy('Đang lưu…', async () => { await savePage(page, original); dirty = false })
  }
  const go = async (d) => { await flush(); open(doc.pages[doc.pages.indexOf(page.id) + d]) }
  const leave = async () => { await flush(); pop(layer) }

  const rotate = (n) => change({
    turns: (page.turns + n) % 4, marks: page.marks.map((m) => rotateMark(m, n)),
    flipH: page.flipV, flipV: page.flipH, // quay một góc vuông thì trục lật đổi chỗ
  })
  const flip = (axis) => change({ [axis === 'h' ? 'flipH' : 'flipV']: !page[axis === 'h' ? 'flipH' : 'flipV'], marks: page.marks.map((m) => flipMark(m, axis)) })
  const crop = () => push((l) => cropScreen(l, { blob: original, page, onDone: (p) => change(p) }))

  /* ---------- Bảng màu và độ sáng ---------- */
  let syncPanel = () => {}
  function togglePanel(kind) {
    panel = panel === kind ? null : kind
    panelBox.hidden = !panel; syncPanel = () => {}
    if (panel === 'filter') {
      const c = chips(FILTERS, page.filter, (id) => { change({ filter: id }) }, 'Màu trang')
      syncPanel = () => c.set(page.filter)
      panelBox.replaceChildren(c, h('button', { type: 'button', class: 'link', onClick: applyAll, hidden: doc.pages.length < 2 }, 'Dùng cho mọi trang'))
    } else if (panel === 'light') {
      const s = ['brightness', 'contrast'].map((k) => slider(k, k === 'brightness' ? 'Độ sáng' : 'Tương phản'))
      syncPanel = () => s.forEach((x) => x.sync())
      panelBox.replaceChildren(...s, h('button', { type: 'button', class: 'link', onClick: () => change({ brightness: 0, contrast: 0 }).then(syncPanel) }, 'Về mặc định'))
    }
    requestAnimationFrame(fit)
  }
  function slider(key, label) {
    const out = h('output', {}, String(page[key]))
    const input = h('input', { type: 'range', min: '-60', max: '60', step: '5', onInput: () => { out.textContent = input.value }, onChange: () => change({ [key]: Number(input.value) }) })
    input.value = page[key]
    const el = h('label', { class: 'slider' }, h('span', {}, label), input, out)
    el.sync = () => { input.value = page[key]; out.textContent = String(page[key]) }
    return el
  }
  async function applyAll() {
    const { filter, brightness, contrast } = page
    await flush()
    await busy('Đang áp dụng…', async (say) => {
      const rest = doc.pages.filter((p) => p !== page.id)
      for (let i = 0; i < rest.length; i++) { say(`Đang áp dụng ${i + 1}/${rest.length}…`); await savePage({ ...(await getPage(rest[i])), filter, brightness, contrast }) }
      toast(`Đã dùng màu này cho ${doc.pages.length} trang`)
    })
  }

  /* ---------- Chữ ký đặt trên trang ---------- */
  function addSignature() {
    push((l) => signsScreen(l, async (blob) => {
      const n = page.marks.length
      const at = Math.min(0.9, 0.82 + 0.03 * (n % 3))
      await change({ marks: [...page.marks, { image: blob, cx: 0.7, cy: at, size: 0.28, angle: 0 }] })
      active = page.marks.length - 1; drawMarks()
      toast('Kéo để đặt vị trí. Kéo nút tròn để phóng to hoặc xoay.')
    }))
  }
  function drawMarks() {
    marksBox.querySelectorAll('img').forEach((i) => setImage(i, null))
    marksBox.replaceChildren(...page.marks.map((m, i) => {
      const img = h('img', { alt: 'Chữ ký', draggable: 'false' })
      setImage(img, m.image)
      const el = h('div', { class: 'mark' + (i === active ? ' on' : '') }, img)
      let live = { ...m }
      const place = () => {
        const W = paper.clientWidth, H = paper.clientHeight
        Object.assign(el.style, { left: live.cx * W + 'px', top: live.cy * H + 'px', width: live.size * Math.sqrt(W * H) + 'px', transform: `translate(-50%,-50%) rotate(${live.angle}deg)` })
      }
      const commit = () => { change({ marks: page.marks.map((x, k) => (k === i ? live : x)) }) }
      let from, moved
      drag(el, {
        start: (e) => { if (e.target.closest('button')) return false; from = { x: e.clientX, y: e.clientY, cx: live.cx, cy: live.cy }; moved = false },
        move: (e) => {
          if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) moved = true
          live = { ...live, cx: clamp(from.cx + (e.clientX - from.x) / paper.clientWidth, 0, 1), cy: clamp(from.cy + (e.clientY - from.y) / paper.clientHeight, 0, 1) }; place()
        },
        end: () => { active = i; moved ? commit() : drawMarks() },
      })
      if (i === active) {
        const handle = h('button', { type: 'button', class: 'mark-size', 'aria-label': 'Phóng to hoặc xoay chữ ký' })
        let base
        const polar = (e) => { const r = paper.getBoundingClientRect(); const dx = e.clientX - r.left - live.cx * r.width, dy = e.clientY - r.top - live.cy * r.height; return { d: Math.hypot(dx, dy), a: (Math.atan2(dy, dx) * 180) / Math.PI } }
        drag(handle, {
          start: (e) => { base = { ...polar(e), size: live.size, angle: live.angle } },
          move: (e) => {
            const p = polar(e)
            let angle = (base.angle + p.a - base.a + 360) % 360
            const near = Math.round(angle / 90) * 90
            if (Math.abs(angle - near) < 5) angle = near % 360
            live = { ...live, size: clamp((base.size * p.d) / base.d, 0.05, 1.2), angle }; place()
          },
          end: commit,
        })
        el.append(handle, h('button', { type: 'button', class: 'mark-del', 'aria-label': 'Bỏ chữ ký khỏi trang', onClick: () => { active = -1; change({ marks: page.marks.filter((_, k) => k !== i) }) } }, icon('close', 16)))
      }
      place()
      return el
    }))
  }

  async function remove() {
    const only = doc.pages.length === 1
    if (!(await confirmBox('Xoá trang?', only ? 'Đây là trang duy nhất, nên tài liệu cũng sẽ bị xoá.' : 'Trang này sẽ bị xoá, không khôi phục được.', 'Xoá trang'))) return
    dirty = false
    if (only) { await deleteDoc(docId); return pop(layer) }
    const i = doc.pages.indexOf(page.id)
    await deletePages(doc, [page.id])
    open(doc.pages[Math.min(i, doc.pages.length - 1)])
  }
  // Khi hệ điều hành đưa app xuống nền thì lưu ngay, phòng khi bị đóng
  const onHide = () => { if (document.hidden && dirty) savePage(page, original).then(() => { dirty = false }) }
  document.addEventListener('visibilitychange', onHide)
  layer.beforeBack = async () => { if (panel) { togglePanel(panel); return false } await flush() }
  layer.onClose = () => { ro.disconnect(); document.removeEventListener('visibilitychange', onHide); canvasBox.querySelectorAll('canvas').forEach(freeCanvas); marksBox.querySelectorAll('img').forEach((i) => setImage(i, null)) }
  layer.onShow = () => { if (!page) open(startId); else requestAnimationFrame(() => { fit(); drawMarks() }) }
  return h('main', { class: 'screen' }, h('header', { class: 'bar' }, h('button', { type: 'button', class: 'link start', onClick: leave }, icon('back'), 'Xong'), h('div', { class: 'pager' }, prevBtn, pos, nextBtn), undoBtn), stage, panelBox, tools)
}
