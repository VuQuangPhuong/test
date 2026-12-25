import { loadImage, drawScaled, toBlob, renderPage, freeCanvas } from './vision.js'
import { detectCorners } from './scan.js'
import { FULL } from './geometry.js'

const ORIGINAL_SIDE = 3600 // khoảng 300 dpi trên khổ A4
let dbp
function db() {
  dbp ??= new Promise((ok, bad) => {
    const r = indexedDB.open('vtpscanner', 1)
    r.onupgradeneeded = () => {
      const d = r.result
      d.createObjectStore('docs', { keyPath: 'id' })
      d.createObjectStore('pages', { keyPath: 'id' })
      d.createObjectStore('blobs')
      d.createObjectStore('signs', { keyPath: 'id' })
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => { dbp = null; bad(r.error) }
  })
  return dbp
}
async function tx(stores, mode, fn) {
  const d = await db()
  return new Promise((ok, bad) => {
    const t = d.transaction(stores, mode)
    let out
    t.oncomplete = () => ok(out && 'result' in out ? out.result : out)
    t.onabort = t.onerror = () => bad(t.error?.name === 'QuotaExceededError' ? new Error('Máy hết bộ nhớ. Hãy xoá bớt tài liệu cũ rồi thử lại.') : t.error)
    out = fn(...stores.map((s) => t.objectStore(s)))
  })
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
// Lưu ArrayBuffer thay cho Blob: WebKit từng làm mất Blob trong IndexedDB
const pack = async (blob) => ({ type: blob.type, buf: await blob.arrayBuffer() })
const unpack = (r) => (r ? new Blob([r.buf], { type: r.type }) : null)
const packMarks = (marks) => Promise.all(marks.map(async (m) => ({ ...m, image: await pack(m.image) })))
const unpackPage = (p) => p && { ...p, marks: p.marks.map((m) => ({ ...m, image: unpack(m.image) })) }

export const listDocs = async () => (await tx(['docs'], 'readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated)
export const getDoc = (id) => tx(['docs'], 'readonly', (s) => s.get(id))
export const getPage = async (id) => unpackPage(await tx(['pages'], 'readonly', (s) => s.get(id)))
export const getOriginal = async (id) => {
  const b = unpack(await tx(['blobs'], 'readonly', (s) => s.get('o:' + id)))
  if (!b) throw new Error('Không tìm thấy ảnh gốc của trang này')
  return b
}
export const getThumb = async (id) => unpack(await tx(['blobs'], 'readonly', (s) => s.get('t:' + id)))

export async function saveDoc(doc) {
  doc.updated = Date.now()
  await tx(['docs'], 'readwrite', (s) => { s.put(doc) })
  return doc
}
export function defaultName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `Bản quét ${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}.${p(d.getMinutes())}`
}
export const createDoc = (name = defaultName()) => saveDoc({ id: uid(), name, created: Date.now(), pages: [] })

export async function deleteDoc(id) {
  const doc = await getDoc(id)
  if (!doc) return
  await tx(['docs', 'pages', 'blobs'], 'readwrite', (d, p, b) => {
    d.delete(id)
    for (const pid of doc.pages) { p.delete(pid); b.delete('o:' + pid); b.delete('t:' + pid) }
  })
}
export async function deletePages(doc, ids) {
  doc.pages = doc.pages.filter((p) => !ids.includes(p))
  doc.updated = Date.now()
  await tx(['docs', 'pages', 'blobs'], 'readwrite', (d, p, b) => {
    d.put(doc)
    for (const pid of ids) { p.delete(pid); b.delete('o:' + pid); b.delete('t:' + pid) }
  })
}

/** Lưu thông số trang và dựng lại ảnh thu nhỏ. */
export async function savePage(page, original) {
  original ??= await getOriginal(page.id)
  const c = await renderPage(page, original, 560)
  const thumb = await pack(await toBlob(c, 'image/jpeg', 0.8))
  freeCanvas(c)
  const marks = await packMarks(page.marks)
  await tx(['pages', 'blobs'], 'readwrite', (p, b) => { p.put({ ...page, marks }); b.put(thumb, 't:' + page.id) })
}

/**
 * Thêm một ảnh thành trang mới của tài liệu.
 * source: Blob, hoặc canvas vừa chụp (khỏi phải nén rồi giải nén lại).
 * opts.hint: khung đang thấy trên màn hình lúc bấm chụp, giúp tìm góc nhanh hơn.
 * opts.raw: giữ nguyên ảnh, không dò mép và không lọc (dùng cho trang ghép).
 */
export async function addPage(doc, source, opts = {}) {
  const img = source instanceof Blob ? await loadImage(source) : source
  const c = drawScaled(img, img.naturalWidth ?? img.width, img.naturalHeight ?? img.height, ORIGINAL_SIDE)
  if (img instanceof HTMLCanvasElement) freeCanvas(img)
  let corners = opts.corners
  if (!corners && !opts.raw) {
    // Ảnh tĩnh có thể rộng hơn khung hình video; chỉ dùng gợi ý khi cùng tỷ lệ
    const same = opts.hint && Math.abs(opts.hint.aspect / (c.width / c.height) - 1) < 0.02
    corners = await detectCorners(c, c.width, c.height, same ? opts.hint.corners : undefined)
  }
  const packed = await pack(await toBlob(c, 'image/jpeg', 0.93))
  const page = {
    id: uid(), corners: corners ?? FULL, mode: 'quad', ratio: 'auto', turns: 0, flipH: false, flipV: false,
    filter: opts.raw ? 'none' : opts.filter ?? 'enhance', brightness: 0, contrast: 0, marks: [],
  }
  await tx(['blobs'], 'readwrite', (b) => { b.put(packed, 'o:' + page.id) })
  await savePage(page, c)
  freeCanvas(c)
  // đọc lại tài liệu: có thể vừa có trang khác được thêm
  const fresh = (await getDoc(doc.id)) ?? doc
  const at = opts.after ? fresh.pages.indexOf(opts.after) + 1 : fresh.pages.length
  fresh.pages.splice(at, 0, page.id)
  doc.pages = fresh.pages
  await saveDoc(doc)
  return page
}

/** Gộp nhiều tài liệu thành một tài liệu mới; tài liệu cũ giữ nguyên. */
export async function mergeDocs(ids, name) {
  const docs = await Promise.all(ids.map(getDoc))
  const pages = []
  for (const d of docs) for (const pid of d.pages) {
    const id = uid()
    const [page, o, t] = [
      await tx(['pages'], 'readonly', (s) => s.get(pid)),
      await tx(['blobs'], 'readonly', (s) => s.get('o:' + pid)),
      await tx(['blobs'], 'readonly', (s) => s.get('t:' + pid)),
    ]
    await tx(['pages', 'blobs'], 'readwrite', (p, b) => { p.put({ ...page, id }); b.put(o, 'o:' + id); b.put(t, 't:' + id) })
    pages.push(id)
  }
  return saveDoc({ id: uid(), name, created: Date.now(), pages })
}

export const listSigns = async () =>
  (await tx(['signs'], 'readonly', (s) => s.getAll())).sort((a, b) => b.created - a.created).map((s) => ({ ...s, image: unpack(s.image) }))
export async function addSign(blob) {
  const image = await pack(blob)
  const sign = { id: uid(), created: Date.now(), image }
  await tx(['signs'], 'readwrite', (s) => { s.put(sign) })
  return { ...sign, image: blob }
}
export const deleteSign = (id) => tx(['signs'], 'readwrite', (s) => { s.delete(id) })
