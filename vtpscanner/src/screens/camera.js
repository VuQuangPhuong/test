import { h, icon, iconBtn, push, pop, toast, setImage, pickFiles, busy } from '../ui.js'
import { detectCorners, makeCanvas, toBlob, freeCanvas, loadImage } from '../lib/vision.js'
import { createDoc, getDoc, addPage, deleteDoc, getThumb } from '../lib/store.js'
import { orderQuad, maxMove } from '../lib/geometry.js'
import { docScreen } from './doc.js'
import { importInto } from './home.js'

const STABLE_MS = 1100

/** opts.docId: thêm trang vào tài liệu có sẵn. opts.onPhoto(canvas): chụp một ảnh rồi trả về (dùng cho chữ ký). */
export function cameraScreen(layer, { docId, onPhoto }) {
  const video = h('video', { playsinline: true, muted: true, autoplay: true })
  video.muted = true
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'cam-overlay')
  svg.innerHTML = '<polygon />'
  const poly = svg.firstChild
  const hint = h('p', { class: 'cam-hint', role: 'status' }, 'Đang mở máy ảnh…')
  const count = h('span', { class: 'badge', hidden: true })
  const last = h('img', { alt: '' })
  const lastBtn = h('button', { type: 'button', class: 'cam-last', 'aria-label': 'Xem các trang đã quét', onClick: finish }, last, count)
  const shutter = h('button', { type: 'button', class: 'shutter', 'aria-label': 'Chụp', onClick: () => shoot() })
  const doneBtn = h('button', { type: 'button', class: 'btn primary', onClick: finish, style: { visibility: 'hidden' } }, 'Xong')
  let auto = !onPhoto && localStorage.vtpAuto !== '0'
  const autoBtn = h('button', { type: 'button', class: 'pill', 'aria-pressed': String(auto), onClick: () => {
    auto = !auto; localStorage.vtpAuto = auto ? '1' : '0'; autoBtn.setAttribute('aria-pressed', String(auto)); still = 0
  } }, icon('auto', 18), 'Tự chụp')
  let torch = false
  const torchBtn = iconBtn('flash', 'Đèn', async () => {
    try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); torch = !torch; torchBtn.setAttribute('aria-pressed', String(torch)) } catch { toast('Máy không bật được đèn', true) }
  }, { hidden: true })
  const flash = h('div', { class: 'cam-flash' })
  const fallback = h('div', { class: 'cam-fallback', hidden: true })

  let stream, track, doc, created = false, taken = 0, live = false, shooting = false
  let quad = null, misses = 0, still = 0, armed = true, opening = 0

  async function open() {
    const turn = ++opening
    fallback.hidden = true
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotSupported' })
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
      if (turn !== opening) { s.getTracks().forEach((t) => t.stop()); return }
      stream = s; track = s.getVideoTracks()[0]
      track.addEventListener('ended', () => { if (live && turn === opening) { close(); open() } })
      video.srcObject = s
      await video.play().catch(() => {})
      torchBtn.hidden = !track.getCapabilities?.().torch
      live = true
      say('Đưa tờ giấy vào khung hình')
      loop(turn)
    } catch (e) {
      if (turn !== opening) return
      const denied = e.name === 'NotAllowedError'
      hint.textContent = ''
      fallback.replaceChildren(
        h('p', { class: 'lead' }, denied ? 'VTPScanner chưa được dùng máy ảnh' : 'Không mở được máy ảnh trong ứng dụng'),
        h('p', {}, denied ? 'Vào Cài đặt của điện thoại › VTPScanner › bật Máy ảnh, rồi thử lại.' : 'Bạn vẫn quét được bằng ứng dụng Máy ảnh của điện thoại.'),
        h('button', { type: 'button', class: 'btn primary', onClick: systemCamera }, 'Chụp bằng Máy ảnh của điện thoại'),
        h('button', { type: 'button', class: 'btn', onClick: open }, 'Thử lại'))
      fallback.hidden = false
    }
  }
  function close() {
    opening++; live = false
    stream?.getTracks().forEach((t) => t.stop())
    stream = null; video.srcObject = null; torch = false; torchBtn.setAttribute('aria-pressed', 'false')
  }
  const say = (t) => { if (hint.textContent !== t) hint.textContent = t }

  async function loop(turn) {
    while (live && turn === opening) {
      const t0 = performance.now()
      if (!shooting && video.videoWidth) {
        try { track_(await detectCorners(video, video.videoWidth, video.videoHeight, 420), t0) } catch (e) { console.error(e); say('Tự tìm mép giấy đang lỗi, bạn vẫn chụp được bình thường'); return }
      }
      await new Promise((r) => setTimeout(r, Math.max(40, 130 - (performance.now() - t0))))
    }
  }
  /** Làm mượt khung nhận diện và đếm thời gian đứng yên để tự chụp. */
  function track_(hit, now) {
    if (shooting) return
    if (!hit) {
      if (++misses > 3) { quad = null; still = 0; armed = true; paint(); say(onPhoto ? 'Đưa chữ ký vào giữa khung hình' : 'Đưa tờ giấy vào khung hình') }
      return
    }
    misses = 0
    const q = orderQuad(hit.corners)
    const moved = quad ? maxMove(quad, q) : 1
    quad = quad && moved < 0.12 ? quad.map((p, i) => ({ x: p.x * 0.45 + q[i].x * 0.55, y: p.y * 0.45 + q[i].y * 0.55 })) : q
    paint()
    if (moved > 0.12) armed = true // giấy đã được thay hoặc dời đi
    if (moved > 0.018) still = 0
    else still ||= now
    if (auto && armed && still) {
      say('Giữ yên máy…')
      if (now - still > STABLE_MS) shoot(true)
    } else say(auto && !armed ? 'Đã chụp. Đặt trang tiếp theo.' : 'Đã thấy tờ giấy')
  }
  function paint() {
    const W = video.videoWidth || 1, H = video.videoHeight || 1
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    poly.setAttribute('points', quad ? quad.map((p) => `${p.x * W},${p.y * H}`).join(' ') : '')
  }

  /** Ưu tiên ảnh tĩnh độ phân giải cao (Android); nếu không có thì lấy khung hình video. */
  async function grab() {
    if (Math.max(video.videoWidth, video.videoHeight) < 2600 && 'ImageCapture' in window) {
      try {
        const blob = await Promise.race([new ImageCapture(track).takePhoto(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 4000))])
        const img = await loadImage(blob)
        if (img.naturalWidth * img.naturalHeight > video.videoWidth * video.videoHeight) {
          const c = makeCanvas(img.naturalWidth, img.naturalHeight)
          c.getContext('2d').drawImage(img, 0, 0)
          return c
        }
      } catch (e) { console.warn('takePhoto', e) }
    }
    const c = makeCanvas(video.videoWidth, video.videoHeight)
    c.getContext('2d').drawImage(video, 0, 0)
    return c
  }
  async function shoot(byAuto = false) {
    if (shooting || !live || !video.videoWidth) return
    shooting = true; shutter.disabled = true
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    say('Đang xử lý…')
    try {
      const canvas = await grab()
      if (onPhoto) { close(); pop(layer); onPhoto(canvas); return }
      const blob = await toBlob(canvas, 'image/jpeg', 0.94)
      freeCanvas(canvas)
      await ensureDoc()
      const page = await addPage(doc, blob)
      await added(page.id)
      armed = false
      say('Đã chụp. Đặt trang tiếp theo.')
    } catch (e) { console.error(e); toast(e.message || 'Chụp chưa được, hãy thử lại', true); if (byAuto) armed = false } finally { shooting = false; still = 0; shutter.disabled = false }
  }
  async function ensureDoc() {
    if (doc) return
    doc = docId && (await getDoc(docId))
    if (!doc) { doc = await createDoc(); created = true }
  }
  async function added(pageId) {
    taken = doc.pages.length
    count.textContent = taken; count.hidden = false; doneBtn.style.visibility = ''
    lastBtn.classList.add('has')
    setImage(last, await getThumb(pageId))
  }
  async function systemCamera() {
    const files = await pickFiles({ camera: true })
    if (!files.length) return
    if (onPhoto) {
      const canvas = await busy('Đang mở ảnh…', async () => { const i = await loadImage(files[0]); const c = makeCanvas(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); return c })
      if (canvas) { close(); pop(layer); onPhoto(canvas) }
      return
    }
    await ensureDoc()
    if (await importInto(doc, files)) added(doc.pages.at(-1))
  }
  function finish() {
    if (!taken) return
    const id = doc.id, fresh = created
    close(); pop(layer)
    if (fresh) push((l) => docScreen(l, id))
  }

  const onVis = () => { if (document.hidden) close(); else if (!live) open() }
  layer.onShow = () => { document.addEventListener('visibilitychange', onVis); open() }
  layer.onClose = async () => {
    close(); document.removeEventListener('visibilitychange', onVis); setImage(last, null)
    if (created && doc && !(await getDoc(doc.id))?.pages.length) deleteDoc(doc.id)
  }
  return h('main', { class: 'screen camera' },
    h('div', { class: 'cam-top' }, iconBtn('close', 'Đóng máy ảnh', () => (taken ? finish() : pop(layer))), !onPhoto && autoBtn, torchBtn),
    h('div', { class: 'cam-view' }, video, svg, flash, hint, fallback),
    h('div', { class: 'cam-bottom' }, onPhoto ? h('span') : lastBtn, shutter, onPhoto ? h('span') : doneBtn))
}
