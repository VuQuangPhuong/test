// Khung giao diện: dựng phần tử, chồng màn hình, bảng trượt, hộp thoại, thông báo.
import { App } from '@capacitor/app'
import { SystemBars } from '@capacitor/core'
import { isNative } from './lib/output.js'

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k === 'class') el.className = v
    else if (k === 'style') Object.assign(el.style, v)
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false))
  return el
}

const P = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 9.2v.1', sign: 'M3 17c3-1 4.500-9 7-9s-2 8 .5 8 2.500-4 4.500-4 .5 3.500 2.500 3.500 2-1.500 3.500-1.500M3 21h18',
  crop: 'M7 2v15h15M2 7h15v15', left: 'M4 9h10a5 5 0 010 10h-3M4 9l4-4M4 9l4 4', right: 'M20 9H10a5 5 0 000 10h3M20 9l-4-4M20 9l-4 4',
  flipH: 'M12 3v18M9 7L3 17h6zM15 7l6 10h-6z', flipV: 'M3 12h18M7 9L17 3v6zM7 15l10 6v-6z',
  filter: 'M12 3a9 9 0 100 18zM12 3a9 9 0 010 18', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M19 5l-1.400 1.400M6.400 17.600L5 19',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', collage: 'M5 3h14v18H5zM8 6h8v5H8zM8 13.500h8v5H8z', send: 'M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8',
  save: 'M12 4v11M8 11.500l4 4 4-4M5 19.500h14', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5', flash: 'M13 2L5 14h6l-1 8 8-12h-6z',
  auto: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 15l3-7 3 7M10 13h4', more: 'M12 5.500v.1M12 12v.1M12 18.500v.1', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3', camera: 'M3 7h4l2-2.500h6L17 7h4v12H3zM12 9.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z', merge: 'M5 3h9v12H5zM10 9h9v12h-9z', undo: 'M4 9h10a5 5 0 010 10H9M4 9l4-4M4 9l4 4',
}
export function icon(name, size = 24) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size)
  s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(s.namespaceURI, 'path')
  p.setAttribute('d', P[name]); s.append(p)
  return s
}
export const iconBtn = (name, label, onClick, props = {}) =>
  h('button', { type: 'button', ...props, class: 'icon-btn ' + (props.class ?? ''), 'aria-label': label, title: label, onClick }, icon(name))
export const toolBtn = (name, label, onClick, props = {}) =>
  h('button', { type: 'button', ...props, class: 'tool ' + (props.class ?? ''), onClick }, icon(name), h('span', {}, label))

/* ---------- Chồng lớp ---------- */
const stack = []
/** build(layer) trả về phần tử; layer có onShow, onHide, onClose, beforeBack tuỳ chọn. */
export function push(build, kind = 'screen') {
  const layer = { kind }
  document.querySelector('.toast')?.remove() // thông báo của màn hình trước
  const prev = stack.at(-1)
  layer.returnFocus = document.activeElement
  layer.el = build(layer)
  if (kind === 'screen') { stack.forEach((l) => { l.el.hidden = true }); prev?.onHide?.() }
  stack.push(layer)
  document.body.append(layer.el)
  layer.onShow?.()
  syncBars()
  return layer
}
/** Chữ trên thanh trạng thái: sáng khi màn hình tối (máy ảnh, cắt), còn lại theo hệ thống. */
function syncBars() {
  if (!isNative) return
  const top = stack.filter((l) => l.kind === 'screen').at(-1)
  SystemBars.setStyle({ style: top.el.matches('.camera, .dark') ? 'DARK' : 'DEFAULT' }).catch(() => {})
}
export function pop(layer = stack.at(-1), result) {
  const i = stack.indexOf(layer)
  if (i < 0) return
  for (const l of stack.splice(i).reverse()) { l.onHide?.(); l.onClose?.(l === layer ? result : undefined); l.el.remove() }
  const wasScreen = layer.kind === 'screen'
  if (wasScreen) {
    let k = stack.length - 1
    while (k > 0 && stack[k].kind !== 'screen') k--
    for (; k >= 0 && k < stack.length; k++) stack[k].el.hidden = false
    stack.at(-1)?.onShow?.()
    syncBars()
  }
  if (layer.returnFocus?.isConnected) layer.returnFocus.focus({ preventScroll: true })
}
async function goBack() {
  const top = stack.at(-1)
  if (top.beforeBack && (await top.beforeBack()) === false) return
  if (stack.length > 1) pop(top)
  else if (isNative) App.minimizeApp?.().catch(() => {})
}
export function setupBack() {
  if (isNative) App.addListener('backButton', goBack)
  else {
    history.pushState({ app: 1 }, '')
    addEventListener('popstate', () => { if (stack.length > 1) { goBack(); history.pushState({ app: 1 }, '') } else history.back() })
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length > 1) goBack() })
}

/* ---------- Bảng trượt và hộp thoại ---------- */
export function sheet(title, fill) {
  return new Promise((resolve) => {
    push((layer) => {
      layer.onClose = resolve
      const close = (v) => pop(layer, v)
      const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'sheet-head' }, h('h2', {}, title), iconBtn('close', 'Đóng', () => close())))
      box.append(...[fill(close, layer)].flat())
      const el = h('div', { class: 'scrim', onClick: (e) => { if (e.target === el) close() } }, box)
      return el
    }, 'sheet')
  })
}
export const menu = (title, items) => sheet(title, (close) => h('div', { class: 'menu' }, items.filter(Boolean).map((it) =>
  h('button', { type: 'button', class: it.danger ? 'danger' : '', onClick: () => close(it.id) }, icon(it.icon), h('span', {}, it.label, it.note && h('small', {}, it.note))))))
export const confirmBox = (title, text, action) => sheet(title, (close) => [
  h('p', {}, text),
  h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn', onClick: () => close(false) }, 'Giữ lại'), h('button', { type: 'button', class: 'btn danger', onClick: () => close(true) }, action)),
])
export const askText = (title, value, action = 'Lưu') => sheet(title, (close, layer) => {
  const input = h('input', { type: 'text', maxlength: '80', value, 'aria-label': title, enterkeyhint: 'done' })
  input.value = value
  layer.onShow = () => { input.focus(); input.select() }
  return h('form', { onSubmit: (e) => { e.preventDefault(); if (input.value.trim()) close(input.value.trim()) } }, input, h('button', { class: 'btn primary wide' }, action))
})

let toastTimer
export function toast(text, error = false) {
  document.querySelector('.toast')?.remove()
  clearTimeout(toastTimer)
  const el = h('div', { class: 'toast' + (error ? ' error' : ''), role: error ? 'alert' : 'status' }, text)
  document.body.append(el)
  toastTimer = setTimeout(() => el.remove(), error ? 6000 : 3800)
}
/** Chạy việc lâu với lớp chờ; lỗi được báo bằng lời, trả về undefined. */
export async function busy(text, work) {
  const label = h('p', {}, text)
  const el = h('div', { class: 'busy', role: 'status' }, h('div', { class: 'busy-box' }, h('div', { class: 'scanbar' }), label))
  const shown = setTimeout(() => document.body.append(el), 140)
  const block = h('div', { class: 'blocker' })
  document.body.append(block)
  try { return await work((t) => { label.textContent = t }) } catch (e) { console.error(e); toast(e?.message || 'Có lỗi, hãy thử lại', true) } finally { clearTimeout(shown); el.remove(); block.remove() }
}
export const chips = (items, current, onPick, label) => {
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': label })
  const draw = (v) => box.replaceChildren(...items.map((it) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(it.id === v), onClick: () => { if (onPick(it.id) !== false) draw(it.id) } }, it.label)))
  draw(current)
  box.set = draw
  return box
}

/** URL ảnh gắn với phần tử, tự thu hồi khi đổi ảnh. */
export function setImage(img, blob) {
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url)
  const url = blob ? URL.createObjectURL(blob) : ''
  img.dataset.url = url
  if (url) img.src = url; else img.removeAttribute('src')
}
export function pickFiles({ multiple = false, camera = false } = {}) {
  return new Promise((ok) => {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'offscreen' })
    input.multiple = multiple
    if (camera) input.setAttribute('capture', 'environment')
    input.onchange = () => { ok([...input.files]); input.remove() }
    input.oncancel = () => { ok([]); input.remove() }
    document.body.append(input) // iOS cần phần tử nằm trong trang
    input.click()
  })
}
/** Kéo bằng ngón tay/chuột: onStart trả false để bỏ qua. */
export function drag(el, { start, move, end }) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button || start?.(e) === false) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    const mv = (ev) => { if (ev.pointerId === e.pointerId) move(ev) }
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      end?.(ev)
    }
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  })
}
