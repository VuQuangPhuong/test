import { h, icon, iconBtn, push, toast, busy, menu, confirmBox, askText, setImage, pickFiles } from '../ui.js'
import { listDocs, getThumb, createDoc, addPage, deleteDoc, mergeDocs, saveDoc, getDoc } from '../lib/store.js'
import { docScreen } from './doc.js'
import { cameraScreen } from './camera.js'
import { signsScreen } from './signs.js'
import { exportSheet } from './export.js'

const when = (t) => {
  const d = new Date(t), today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('vi', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()

export async function importInto(doc, files) {
  let done = 0
  const bad = []
  await busy('Đang xử lý ảnh…', async (say) => {
    for (const f of files) {
      say(`Đang xử lý ảnh ${done + bad.length + 1}/${files.length}…`)
      try { await addPage(doc, f); done++ } catch (e) { console.error(e); bad.push(`${f.name}: ${e.message}`) }
    }
  })
  if (bad.length) toast(bad.length === 1 ? bad[0] : `${bad.length} ảnh không mở được. Hãy dùng ảnh JPG hoặc PNG.`, true)
  return done
}

export function home(layer) {
  let docs = [], picked = null
  const search = h('input', { type: 'search', placeholder: 'Tìm tài liệu', 'aria-label': 'Tìm tài liệu', enterkeyhint: 'search', onInput: draw })
  const list = h('ul', { class: 'docs' })
  const title = h('h1', {}, 'VTPScanner')
  const selectBtn = h('button', { type: 'button', class: 'link', onClick: () => { picked = picked ? null : new Set(); draw() } }, 'Chọn')
  const dock = h('nav', { class: 'dock' })

  async function draw() {
    const q = fold(search.value.trim())
    const shown = docs.filter((d) => fold(d.name).includes(q))
    selectBtn.textContent = picked ? 'Xong' : 'Chọn'
    selectBtn.hidden = !docs.length
    search.parentElement.hidden = !docs.length
    title.textContent = picked ? (picked.size ? `Đã chọn ${picked.size}` : 'Chọn tài liệu') : 'VTPScanner'
    list.querySelectorAll('img').forEach((i) => setImage(i, null))
    list.replaceChildren(...shown.map(card))
    if (!shown.length) {
      list.append(h('li', { class: 'empty' }, h('div', { class: 'marks4' }, icon('camera', 40)),
        docs.length ? h('p', {}, `Không có tài liệu nào tên "${search.value.trim()}".`)
          : [h('p', { class: 'lead' }, 'Đặt giấy lên mặt bàn khác màu rồi bấm nút đỏ.'), h('p', {}, 'Ứng dụng tự tìm mép giấy, nắn thẳng và làm sạch nền. Ảnh chỉ nằm trên máy của bạn.')]))
    }
    drawDock()
  }
  function card(d) {
    const img = h('img', { alt: '' })
    if (d.pages[0]) getThumb(d.pages[0]).then((b) => b && setImage(img, b))
    const open = () => {
      if (picked) { picked.has(d.id) ? picked.delete(d.id) : picked.add(d.id); draw() } else push((l) => docScreen(l, d.id))
    }
    return h('li', { class: 'doc' + (picked?.has(d.id) ? ' picked' : '') },
      h('button', { type: 'button', class: 'doc-open', onClick: open, 'aria-pressed': picked ? String(picked.has(d.id)) : null },
        h('span', { class: 'stack', 'data-n': String(Math.min(3, d.pages.length)) }, img, picked && h('span', { class: 'tick' }, icon('check', 18))),
        h('span', { class: 'doc-name' }, d.name), h('span', { class: 'doc-meta' }, `${d.pages.length} trang · ${when(d.updated)}`)),
      !picked && iconBtn('more', `Tuỳ chọn cho ${d.name}`, () => docMenu(d), { class: 'doc-more' }))
  }
  async function docMenu(d) {
    const act = await menu(d.name, [
      { id: 'export', icon: 'send', label: 'Xuất hoặc gửi' }, { id: 'rename', icon: 'edit', label: 'Đổi tên' }, { id: 'delete', icon: 'trash', label: 'Xoá', danger: true }])
    if (act === 'export') return exportSheet(d, d.pages)
    if (act === 'rename') { const name = await askText('Đổi tên', d.name); if (name) await saveDoc({ ...(await getDoc(d.id)), name }) }
    if (act === 'delete' && (await confirmBox('Xoá tài liệu?', `"${d.name}" và ${d.pages.length} trang sẽ bị xoá khỏi máy, không khôi phục được.`, 'Xoá'))) await deleteDoc(d.id)
    refresh()
  }
  function drawDock() {
    dock.classList.toggle('selecting', !!picked)
    if (picked) {
      const n = picked.size
      dock.replaceChildren(
        h('button', { type: 'button', class: 'btn', disabled: n < 2, onClick: merge }, icon('merge', 20), 'Ghép thành một'),
        h('button', { type: 'button', class: 'btn danger', disabled: !n, onClick: removePicked }, icon('trash', 20), 'Xoá'))
    } else dock.replaceChildren(
      h('button', { type: 'button', class: 'dock-side', onClick: fromGallery }, icon('image'), h('span', {}, 'Lấy từ ảnh')),
      h('button', { type: 'button', class: 'shutter', 'aria-label': 'Quét tài liệu', onClick: () => push((l) => cameraScreen(l, {})) }, icon('camera', 30)),
      h('button', { type: 'button', class: 'dock-side', onClick: () => push(signsScreen) }, icon('sign'), h('span', {}, 'Chữ ký')))
  }
  async function merge() {
    const ids = docs.filter((d) => picked.has(d.id)).sort((a, b) => a.created - b.created)
    const name = await askText('Tên tài liệu ghép', `${ids[0].name} (ghép)`, 'Ghép')
    if (!name) return
    const doc = await busy('Đang ghép…', () => mergeDocs(ids.map((d) => d.id), name))
    if (!doc) return
    picked = null
    await refresh()
    toast(`Đã ghép ${doc.pages.length} trang. Tài liệu gốc vẫn giữ nguyên.`)
  }
  async function removePicked() {
    if (!(await confirmBox('Xoá tài liệu đã chọn?', `${picked.size} tài liệu sẽ bị xoá khỏi máy, không khôi phục được.`, 'Xoá'))) return
    for (const id of picked) await deleteDoc(id)
    picked = null
    refresh()
  }
  async function fromGallery() {
    const files = await pickFiles({ multiple: true })
    if (!files.length) return
    const doc = await createDoc()
    if (await importInto(doc, files)) push((l) => docScreen(l, doc.id))
    else await deleteDoc(doc.id)
    refresh()
  }
  async function refresh() {
    try { docs = await listDocs() } catch (e) { toast('Không mở được kho tài liệu: ' + e.message, true) }
    draw()
  }
  layer.onShow = refresh
  layer.beforeBack = () => { if (picked) { picked = null; draw(); return false } }
  return h('main', { class: 'screen home' },
    h('header', { class: 'bar' }, title, selectBtn),
    h('div', { class: 'content' }, h('label', { class: 'search' }, icon('search', 20), search), list), dock)
}
