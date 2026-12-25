import { h, icon, iconBtn, push, pop, toast, setImage, pickFiles, busy } from '../ui.js'
import { makeCanvas, freeCanvas, loadImage } from '../lib/vision.js'
import { scanFrame, resetScan } from '../lib/scan.js'
import { createDoc, getDoc, addPage, deleteDoc, getThumb } from '../lib/store.js'
import { maxMove, estimateAspect } from '../lib/geometry.js'
import { docScreen } from './doc.js'
import { importInto } from './home.js'

const STABLE_MS = 450 // giữ yên chừng này thì tự chụp
const STEADY = 0.02 // khung lệch dưới 2% bề rộng ảnh vẫn coi là yên (tay người luôn rung nhẹ)
const LOST_MS = 260
const MAX_QUEUE = 3
const STILL = 'ImageCapture' in window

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
    auto = !auto; localStorage.vtpAuto = auto ? '1' : '0'; autoBtn.setAttribute('aria-pressed', String(auto)); since = 0
  } }, icon('auto', 18), 'Tự chụp')
  let torch = false
  const torchBtn = iconBtn('flash', 'Đèn', async () => {
    try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); torch = !torch; torchBtn.setAttribute('aria-pressed', String(torch)) } catch { toast('Máy không bật được đèn', true) }
  }, { hidden: true })
  const flash = h('div', { class: 'cam-flash' })
  const fallback = h('div', { class: 'cam-fallback', hidden: true })

  let stream, track, capture, photoSize, doc, created = false, live = false, shooting = false, opening = 0
  let quad = null, shown = null, anchor = null, since = 0, seenAt = 0, armed = true, shotQuad = null
  let taken = 0, queued = 0, chain = Promise.resolve()

  async function open() {
    const turn = ++opening
    fallback.hidden = true
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotSupported' })
      // Có chụp ảnh tĩnh riêng (Android) thì khung xem trước chỉ cần vừa đủ nét: nhẹ và mượt hơn hẳn 4K.
      const [width, height] = STILL && localStorage.vtpStill !== '0' ? [1920, 1440] : [3840, 2160]
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30 } } })
      if (turn !== opening) { s.getTracks().forEach((t) => t.stop()); return }
      stream = s; track = s.getVideoTracks()[0]
      track.addEventListener('ended', () => { if (live && turn === opening) { close(); open() } })
      video.srcObject = s
      await video.play().catch(() => {})
      const can = track.getCapabilities?.() ?? {}
      torchBtn.hidden = !can.torch
      if (can.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {})
      preparePhoto()
      live = true
      say(onPhoto ? 'Đưa chữ ký vào giữa khung hình' : 'Đưa tờ giấy vào khung hình')
      if (!onPhoto) { resetScan().catch(() => {}); scanLoop(turn); requestAnimationFrame(() => paint(turn)) }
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
  /** Hỏi trước cỡ ảnh tĩnh để lúc bấm không phải chờ; chặn ở khoảng 12 MP cho khỏi tràn bộ nhớ. */
  async function preparePhoto() {
    capture = photoSize = null
    if (!STILL || localStorage.vtpStill === '0') return
    capture = new ImageCapture(track)
    try {
      const { imageWidth: w, imageHeight: ht } = await capture.getPhotoCapabilities()
      if (!w?.max || !ht?.max) return
      const k = Math.min(1, 4096 / Math.max(w.max, ht.max))
      photoSize = { imageWidth: Math.max(w.min, Math.round(w.max * k)), imageHeight: Math.max(ht.min, Math.round(ht.max * k)) }
    } catch { /* máy không khai báo: dùng cỡ mặc định */ }
  }
  function close() {
    opening++; live = false; quad = shown = anchor = null; since = 0
    stream?.getTracks().forEach((t) => t.stop())
    stream = capture = null; video.srcObject = null; torch = false; torchBtn.setAttribute('aria-pressed', 'false')
    poly.setAttribute('points', '')
  }
  const say = (t) => { if (hint.textContent !== t) hint.textContent = t }

  /** Mỗi khung hình mới của máy ảnh được dò đúng một lần; đang bận thì bỏ qua khung hình đó. */
  async function scanLoop(turn) {
    // Khung hình tới trong lúc đang dò được ghi nhận lại, dò xong là làm tiếp ngay
    let fresh = true, wake = null
    const arrive = () => {
      if (!live || turn !== opening) return wake?.()
      fresh = true; wake?.()
      video.requestVideoFrameCallback ? video.requestVideoFrameCallback(arrive) : requestAnimationFrame(arrive)
    }
    const next = async () => {
      if (!fresh) await new Promise((r) => { const t = setTimeout(r, 250); wake = () => { clearTimeout(t); r() } })
      fresh = false; wake = null
    }
    arrive()
    let fails = 0, frames = 0, from = performance.now()
    while (live && turn === opening) {
      await next()
      // Đang lưu trang và chưa có trang mới để chụp: dò thưa lại, nhường máy cho việc lưu
      if (queued && !armed) await new Promise((r) => setTimeout(r, 120))
      if (!live || turn !== opening) return
      if (!video.videoWidth || shooting) { await new Promise((r) => setTimeout(r, 30)); continue }
      try {
        const hit = await scanFrame(video)
        if (!live || turn !== opening) return
        fails = 0; frames++
        video.dataset.first ??= Math.round(hit.total)
        const now = performance.now()
        if (now - from > 1000) { video.dataset.scan = `${Math.round((frames * 1000) / (now - from))} lần/giây, dò ${hit.ms.toFixed(1)} ms, cả vòng ${hit.total.toFixed(0)} ms, ${hit.how}`; frames = 0; from = now }
        if (!shooting) follow(hit.corners, now)
      } catch (e) {
        console.error(e)
        if (++fails > 4) { quad = null; say('Tự tìm mép giấy đang lỗi, bạn vẫn chụp được bình thường'); return }
      }
    }
  }
  function follow(q, now) {
    if (!q) {
      if (now - seenAt > LOST_MS) { quad = null; since = 0; say('Đưa tờ giấy vào khung hình') }
      if (now - seenAt > 600) armed = true
      return
    }
    seenAt = now
    if (!quad) { anchor = q; since = now } else if (maxMove(anchor, q) > STEADY) { anchor = q; since = now }
    quad = q
    if (!armed && shotQuad && maxMove(shotQuad, q) > 0.12) armed = true // giấy đã được thay hoặc dời đi
    if (!auto || !armed) return say(auto ? 'Đã chụp. Đặt trang tiếp theo.' : sheetName(q))
    say(now - since > 160 ? 'Giữ yên máy…' : sheetName(q))
    if (now - since > STABLE_MS && queued < MAX_QUEUE) shoot(true)
  }
  const sheetName = (q) => {
    const r = estimateAspect(q, video.videoWidth, video.videoHeight), long = Math.max(r, 1 / r)
    return Math.abs(long / Math.SQRT2 - 1) < 0.06 ? 'Đã thấy giấy khổ A4/A3' : 'Đã thấy tờ giấy'
  }
  /** Vẽ khung theo nhịp màn hình, trượt mượt giữa hai lần dò. */
  function paint(turn) {
    if (!live || turn !== opening) return
    if (quad) {
      shown = shown && maxMove(shown, quad) < 0.15 ? shown.map((p, i) => ({ x: p.x + (quad[i].x - p.x) * 0.55, y: p.y + (quad[i].y - p.y) * 0.55 })) : quad
      const W = video.videoWidth, H = video.videoHeight, box = `0 0 ${W} ${H}`
      if (svg.getAttribute('viewBox') !== box) svg.setAttribute('viewBox', box)
      poly.setAttribute('points', shown.map((p) => `${(p.x * W).toFixed(1)},${(p.y * H).toFixed(1)}`).join(' '))
    } else if (shown) { shown = null; poly.setAttribute('points', '') }
    requestAnimationFrame(() => paint(turn))
  }

  /** Ưu tiên ảnh tĩnh độ phân giải cao (Android); nếu không có thì lấy khung hình video. */
  async function grab() {
    if (capture) {
      try {
        return await Promise.race([capture.takePhoto(photoSize ?? undefined), new Promise((_, no) => setTimeout(() => no(new Error('Máy ảnh trả ảnh quá chậm')), 3000))])
      } catch (e) {
        // Máy này không chụp ảnh tĩnh được: từ lần mở sau dùng video độ phân giải cao
        console.warn('takePhoto', e); localStorage.vtpStill = '0'; capture = null
      }
    }
    const c = makeCanvas(video.videoWidth, video.videoHeight)
    c.getContext('2d').drawImage(video, 0, 0)
    return c
  }
  async function shoot(byAuto = false) {
    if (shooting || !live || !video.videoWidth || queued >= MAX_QUEUE) return
    shooting = true; shutter.disabled = true
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    navigator.vibrate?.(20)
    const seen = quad && { corners: quad, aspect: video.videoWidth / video.videoHeight }
    try {
      const photo = await grab()
      if (onPhoto) {
        const canvas = photo instanceof Blob ? await toCanvas(photo) : photo
        close(); pop(layer); onPhoto(canvas); return
      }
      shotQuad = seen?.corners ?? null; armed = false
      say('Đã chụp. Đặt trang tiếp theo.')
      process(photo, seen)
    } catch (e) { console.error(e); toast(e.message || 'Chụp chưa được, hãy thử lại', true); if (byAuto) armed = false } finally { shooting = false; since = performance.now(); shutter.disabled = queued >= MAX_QUEUE }
  }
  /** Tìm góc chính xác, nắn và lưu ở phía sau; máy ảnh chụp tiếp được ngay. */
  function process(photo, seen) {
    queued++; tally()
    chain = chain.then(async () => {
      try {
        await ensureDoc()
        const page = await addPage(doc, photo, { hint: seen })
        taken = doc.pages.length
        lastBtn.classList.add('has')
        setImage(last, await getThumb(page.id))
      } catch (e) { console.error(e); toast(e.message || 'Trang vừa chụp chưa lưu được, hãy chụp lại', true) } finally { queued--; tally(); shutter.disabled = shooting }
    })
  }
  function tally() {
    const n = taken + queued
    count.textContent = n; count.hidden = !n; doneBtn.style.visibility = n ? '' : 'hidden'
  }
  const toCanvas = async (blob) => { const i = await loadImage(blob), c = makeCanvas(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); return c }
  async function ensureDoc() {
    if (doc) return
    doc = docId && (await getDoc(docId))
    if (doc) taken = doc.pages.length
    else { doc = await createDoc(); created = true }
  }
  async function systemCamera() {
    const files = await pickFiles({ camera: true })
    if (!files.length) return
    if (onPhoto) {
      const canvas = await busy('Đang mở ảnh…', () => toCanvas(files[0]))
      if (canvas) { close(); pop(layer); onPhoto(canvas) }
      return
    }
    await ensureDoc()
    if (await importInto(doc, files)) { taken = doc.pages.length; tally(); lastBtn.classList.add('has'); setImage(last, await getThumb(doc.pages.at(-1))) }
  }
  async function finish() {
    if (!taken && !queued) return
    close()
    if (queued) await busy('Đang lưu các trang…', () => chain)
    if (!doc?.pages.length) return open()
    const id = doc.id, fresh = created
    pop(layer)
    if (fresh) push((l) => docScreen(l, id))
  }

  const onVis = () => { if (document.hidden) close(); else if (!live) open() }
  layer.onShow = () => { document.addEventListener('visibilitychange', onVis); open() }
  layer.beforeBack = async () => { if (queued) { close(); await busy('Đang lưu các trang…', () => chain) } }
  layer.onClose = async () => {
    close(); document.removeEventListener('visibilitychange', onVis); setImage(last, null)
    await chain
    if (created && doc && !(await getDoc(doc.id))?.pages.length) deleteDoc(doc.id)
  }
  return h('main', { class: 'screen camera' },
    h('div', { class: 'cam-top' }, iconBtn('close', 'Đóng máy ảnh', () => (taken || queued ? finish() : pop(layer))), !onPhoto && autoBtn, torchBtn),
    h('div', { class: 'cam-view' }, video, svg, flash, hint, fallback),
    h('div', { class: 'cam-bottom' }, onPhoto ? h('span') : lastBtn, shutter, onPhoto ? h('span') : doneBtn))
}
