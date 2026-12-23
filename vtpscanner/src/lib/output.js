// Xuất file: dựng PDF/JPG/PNG rồi lưu, chia sẻ hoặc gửi email.
import { PDFDocument } from '@cantoo/pdf-lib'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { VtpNative } from 'vtp-native'
import { getOriginal, getPage } from './store.js'
import { renderPage, toBlob, freeCanvas } from './vision.js'

const MM = 72 / 25.4
export const PAPERS = [
  { id: 'a4', label: 'A4', mm: [210, 297] },
  { id: 'fit', label: 'Theo ảnh', mm: null },
  { id: 'a3', label: 'A3', mm: [297, 420] },
  { id: 'a5', label: 'A5', mm: [148, 210] },
  { id: 'letter', label: 'Letter', mm: [215.9, 279.4] },
]
export const QUALITIES = [
  { id: 'high', label: 'Nét', side: 3508, q: 0.88 },
  { id: 'mid', label: 'Vừa', side: 2339, q: 0.8 },
  { id: 'low', label: 'Nhẹ', side: 1600, q: 0.68 },
]
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }

export const cleanName = (s) => s.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || 'VTPScanner'

/** Đặt ảnh vừa khổ giấy, tự chọn trang dọc/ngang theo ảnh. Đơn vị: point. */
export function layoutOnPaper(imgW, imgH, mm, marginMm = 0) {
  if (!mm) {
    // chiều rộng (hoặc cao, nếu ngang) bằng A4
    const w = imgW <= imgH ? 210 * MM : 297 * MM
    return { page: [w, (w * imgH) / imgW], box: { x: 0, y: 0, width: w, height: (w * imgH) / imgW } }
  }
  const [a, b] = mm.map((v) => v * MM)
  const page = imgW <= imgH ? [a, b] : [b, a]
  const m = marginMm * MM
  const k = Math.min((page[0] - 2 * m) / imgW, (page[1] - 2 * m) / imgH)
  const width = imgW * k, height = imgH * k
  return { page, box: { x: (page[0] - width) / 2, y: (page[1] - height) / 2, width, height } }
}

/** images: [{ bytes, w, h }] (JPEG). password rỗng = không khoá. */
export async function buildPdf(images, { title, paper = 'a4', margin = 0, password = '' }) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(title); pdf.setProducer('VTPScanner'); pdf.setCreator('VTPScanner')
  const mm = PAPERS.find((p) => p.id === paper).mm
  for (const im of images) {
    const jpg = await pdf.embedJpg(im.bytes)
    const { page, box } = layoutOnPaper(im.w, im.h, mm, margin)
    pdf.addPage(page).drawImage(jpg, box)
  }
  if (password) {
    // Mật khẩu chủ sở hữu ngẫu nhiên: PDF chỉ có một mật khẩu, là mật khẩu người dùng đặt
    const owner = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
    pdf.encrypt({ userPassword: password, ownerPassword: owner, permissions: { printing: 'highResolution', copying: true, modifying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } })
  }
  return pdf.save()
}

/** opts: { format, paper, quality, margin, password }. Trả về [{ name, blob }]. */
export async function buildFiles(name, pageIds, opts, onProgress = () => {}) {
  const base = cleanName(name)
  const q = QUALITIES.find((x) => x.id === opts.quality)
  const images = [], files = []
  for (let i = 0; i < pageIds.length; i++) {
    onProgress(i + 1, pageIds.length)
    const page = await getPage(pageIds[i])
    const canvas = await renderPage(page, await getOriginal(page.id), q.side)
    const type = opts.format === 'png' ? MIME.png : MIME.jpg
    const blob = await toBlob(canvas, type, q.q)
    if (opts.format === 'pdf') images.push({ bytes: await blob.arrayBuffer(), w: canvas.width, h: canvas.height })
    else files.push({ name: `${base}${pageIds.length > 1 ? `-${String(i + 1).padStart(2, '0')}` : ''}.${opts.format}`, blob })
    freeCanvas(canvas)
  }
  if (opts.format !== 'pdf') return files
  const bytes = await buildPdf(images, { title: name, paper: opts.paper, margin: opts.margin ? 10 : 0, password: opts.password })
  return [{ name: base + '.pdf', blob: new Blob([bytes], { type: MIME.pdf }) }]
}

/* ---------- Đưa file ra ngoài ---------- */
export const isNative = Capacitor.isNativePlatform()
export const platform = Capacitor.getPlatform()

const base64 = (blob) => new Promise((ok, bad) => {
  const r = new FileReader()
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1))
  r.onerror = () => bad(r.error)
  r.readAsDataURL(blob)
})
/** Ghi từng khúc để file lớn không làm tràn bộ nhớ cầu nối. */
async function toCache({ name, blob }, dir) {
  const path = `${dir}/${name}`, STEP = 3 * 1024 * 512
  for (let at = 0; at === 0 || at < blob.size; at += STEP) {
    const data = await base64(blob.slice(at, at + STEP))
    if (at === 0) await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true })
    else await Filesystem.appendFile({ path, data, directory: Directory.Cache })
  }
  return (await Filesystem.getUri({ path, directory: Directory.Cache })).uri
}
const cacheAll = async (files) => {
  const dir = 'exports/' + Date.now()
  const out = []
  for (const f of files) out.push(await toCache(f, dir))
  return out
}
/** File tạm cho chia sẻ/email: dọn ở lần mở app sau, vì app mail còn đọc sau khi mình rời đi. */
export const cleanExports = () => isNative && Filesystem.rmdir({ path: 'exports', directory: Directory.Cache, recursive: true }).catch(() => {})

function download(files) {
  files.forEach((f, i) => setTimeout(() => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f.blob); a.download = f.name
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  }, i * 350))
}

const cancelled = (e) => e?.name === 'AbortError' || /cancel/i.test(e?.message ?? '')

/** Trả về câu thông báo, hoặc null khi người dùng tự huỷ. */
export async function saveFiles(files) {
  const many = files.length > 1 ? `${files.length} file` : files[0].name
  if (platform === 'android') {
    let where = ''
    const uris = await cacheAll(files)
    for (let i = 0; i < files.length; i++) where = (await VtpNative.saveToDownloads({ file: uris[i], name: files[i].name, mime: files[i].blob.type })).location
    return files.length > 1 ? `Đã lưu ${many} vào Download/VTPScanner` : `Đã lưu ${where}`
  }
  if (platform === 'ios') {
    const uris = await cacheAll(files)
    let last = ''
    for (let i = 0; i < files.length; i++) {
      const [, stem, ext] = files[i].name.match(/^(.*)(\.[^.]+)$/)
      let to = files[i].name
      for (let n = 1; await Filesystem.stat({ path: to, directory: Directory.Documents }).then(() => true, () => false); n++) to = `${stem} (${n})${ext}`
      await Filesystem.copy({ from: uris[i], to, toDirectory: Directory.Documents })
      last = to
    }
    return `Đã lưu ${files.length > 1 ? many : last} vào Tệp › Trên iPhone › VTPScanner`
  }
  download(files)
  return `Đã tải xuống ${many}`
}

export async function shareFiles(files, title) {
  try {
    if (isNative) { await Share.share({ title, files: await cacheAll(files), dialogTitle: 'Chia sẻ tài liệu' }); return null }
    const list = files.map((f) => new File([f.blob], f.name, { type: f.blob.type }))
    if (navigator.canShare?.({ files: list })) { await navigator.share({ files: list, title }); return null }
  } catch (e) {
    if (cancelled(e)) return null
    if (isNative || e.name !== 'NotAllowedError') throw e
  }
  download(files)
  return 'Trình duyệt này không chia sẻ được file nên file đã được tải xuống'
}

export async function emailFiles(files, title, locked) {
  const body = `Gửi anh/chị tài liệu "${title}" (${files.map((f) => f.name).join(', ')}).` +
    (locked ? '\n\nFile có mật khẩu, tôi sẽ gửi mật khẩu qua kênh khác.' : '')
  if (isNative) {
    const uris = await cacheAll(files)
    const { opened } = await VtpNative.composeEmail({ subject: title, body, files: uris })
    if (opened) return null
    try { await Share.share({ title, files: uris, dialogTitle: 'Gửi qua ứng dụng khác' }) } catch (e) { if (!cancelled(e)) throw e }
    return platform === 'ios' ? 'Ứng dụng Mail chưa có tài khoản. Bạn có thể chọn Gmail/Outlook trong bảng chia sẻ.' : null
  }
  // Web không đính kèm được vào mailto: dùng bảng chia sẻ, hoặc tải file rồi mở thư soạn sẵn
  const list = files.map((f) => new File([f.blob], f.name, { type: f.blob.type }))
  if (navigator.canShare?.({ files: list })) return shareFiles(files, title)
  download(files)
  location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
  return 'File đã tải xuống. Hãy đính kèm file vào thư vừa mở.'
}
