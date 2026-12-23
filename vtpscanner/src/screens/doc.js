import { h, icon, iconBtn, toolBtn, push, pop, toast, busy, menu, confirmBox, askText, setImage, pickFiles, sheet } from '../ui.js'
import { getDoc, getThumb, saveDoc, deletePages, addPage, deleteDoc } from '../lib/store.js'
import { cameraScreen } from './camera.js'
import { importInto } from './home.js'
import { pageScreen } from './page.js'
import { exportSheet } from './export.js'
import { LAYOUTS, makeCollage } from '../lib/collage.js'

export function docScreen(layer, id) {
  let doc, picked = null
  const title = h('button', { type: 'button', class: 'doc-title', onClick: rename })
  const grid = h('ol', { class: 'pages' })
  const selectBtn = h('button', { type: 'button', class: 'link', onClick: () => { picked = picked ? null : []; draw() } })
  const dock = h('nav', { class: 'dock tools' })

  async function refresh() { doc = await getDoc(id); if (!doc) return pop(layer); draw() }
  function draw() {
    title.replaceChildren(h('span', {}, doc.name), icon('edit', 16))
    selectBtn.textContent = picked ? 'Xong' : 'Chọn'
    selectBtn.hidden = !doc.pages.length
    grid.querySelectorAll('img').forEach((i) => setImage(i, null))
    grid.replaceChildren(...doc.pages.map(cell))
    if (!picked) grid.append(h('li', { class: 'page add' }, h('button', { type: 'button', onClick: add }, icon('plus', 28), 'Thêm trang')))
    if (picked) dock.replaceChildren(
      toolBtn('collage', 'Ghép vào 1 trang', collage, { disabled: picked.length < 1 }),
      toolBtn('send', 'Xuất trang chọn', () => exportSheet(doc, doc.pages.filter((p) => picked.includes(p))), { disabled: !picked.length }),
      toolBtn('trash', 'Xoá', removePicked, { disabled: !picked.length, class: 'danger' }))
    else dock.replaceChildren(
      toolBtn('camera', 'Quét thêm', () => push((l) => cameraScreen(l, { docId: id }))), toolBtn('image', 'Lấy từ ảnh', fromGallery),
      h('button', { type: 'button', class: 'btn primary grow', disabled: !doc.pages.length, onClick: () => exportSheet(doc, doc.pages) }, icon('send', 20), 'Xuất / Gửi'))
  }
  function cell(pid, i) {
    const img = h('img', { alt: '', draggable: 'false' })
    getThumb(pid).then((b) => b && setImage(img, b))
    const n = picked?.indexOf(pid) ?? -1
    const li = h('li', { class: 'page' + (n >= 0 ? ' picked' : ''), 'data-id': pid },
      h('button', { type: 'button', 'aria-label': `Trang ${i + 1}`, 'aria-pressed': picked ? String(n >= 0) : null, onClick: () => {
        if (li.dataset.moved) return
        if (picked) { n >= 0 ? picked.splice(n, 1) : picked.push(pid); draw() } else push((l) => pageScreen(l, id, pid))
      } }, img, picked && h('span', { class: 'tick' }, n >= 0 ? String(n + 1) : '')),
      h('span', { class: 'page-no' }, String(i + 1)))
    if (!picked) sortable(li)
    return li
  }
  /** Giữ rồi kéo để đổi thứ tự trang. */
  function sortable(li) {
    let timer, on = false, sx, sy, lastE, raf
    const btn = li.firstChild
    const stopScroll = (e) => { if (on) e.preventDefault() }
    btn.addEventListener('contextmenu', (e) => e.preventDefault())
    btn.addEventListener('touchmove', stopScroll, { passive: false })
    btn.addEventListener('pointerdown', (e) => {
      if (e.button) return
      sx = e.clientX; sy = e.clientY; delete li.dataset.moved
      timer = setTimeout(() => { on = true; li.classList.add('lifted'); navigator.vibrate?.(15); btn.setPointerCapture(e.pointerId); lastE = e; scroll() }, 280)
    })
    const scroll = () => {
      if (!on) return
      const box = grid.parentElement, r = box.getBoundingClientRect()
      if (lastE.clientY < r.top + 60) box.scrollTop -= 8
      else if (lastE.clientY > r.bottom - 60) box.scrollTop += 8
      raf = requestAnimationFrame(scroll)
    }
    btn.addEventListener('pointermove', (e) => {
      if (!on) { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 9) clearTimeout(timer); return }
      lastE = e; li.dataset.moved = '1'
      const over = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest?.('li.page:not(.add)')).find((x) => x && x !== li)
      if (!over || over.parentElement !== grid) return
      const all = [...grid.children]
      all.indexOf(over) > all.indexOf(li) ? over.after(li) : over.before(li)
    })
    const end = async () => {
      clearTimeout(timer)
      if (!on) return
      on = false; cancelAnimationFrame(raf); li.classList.remove('lifted')
      const order = [...grid.querySelectorAll('li[data-id]')].map((x) => x.dataset.id)
      li.dataset.moved = '1' // chặn cú bấm theo sau thao tác giữ
      if (order.join() !== doc.pages.join()) { doc.pages = order; await saveDoc(doc) }
      setTimeout(draw, 30)
    }
    btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end)
  }
  async function rename() { const name = await askText('Đổi tên', doc.name); if (name) { doc.name = name; await saveDoc(doc); draw() } }
  async function add() {
    const how = await menu('Thêm trang', [{ id: 'cam', icon: 'camera', label: 'Quét bằng máy ảnh' }, { id: 'img', icon: 'image', label: 'Lấy từ ảnh trong máy' }])
    if (how === 'cam') push((l) => cameraScreen(l, { docId: id })); else if (how === 'img') fromGallery()
  }
  async function fromGallery() { const files = await pickFiles({ multiple: true }); if (files.length) { await importInto(doc, files); refresh() } }
  async function collage() {
    const usable = LAYOUTS.filter((l) => picked.length <= l.cells.length)
    if (!usable.length) return toast('Ghép được tối đa 4 trang vào một trang. Hãy bỏ chọn bớt.', true)
    const pick = await sheet('Ghép vào 1 trang A4', (close) => h('div', { class: 'layouts' }, usable.map((l) =>
      h('button', { type: 'button', onClick: () => close(l) }, h('span', { class: 'mini' }, l.cells.map((c) => h('i', { style: { left: c.x / 2.1 + '%', top: c.y / 2.97 + '%', width: c.w / 2.1 + '%', height: c.h / 2.97 + '%' } }))), l.label))))
    if (!pick) return
    const ids = [...picked]
    await busy('Đang ghép…', async () => {
      await addPage(doc, await makeCollage(ids, pick), { raw: true, after: doc.pages.filter((p) => ids.includes(p)).at(-1) })
      picked = null
      toast('Đã tạo trang ghép. Các trang gốc vẫn còn.')
    })
    refresh()
  }
  async function removePicked() {
    const all = picked.length === doc.pages.length
    if (!(await confirmBox('Xoá trang?', all ? 'Đây là toàn bộ các trang, nên tài liệu cũng sẽ bị xoá.' : `${picked.length} trang sẽ bị xoá, không khôi phục được.`, 'Xoá'))) return
    if (all) { await deleteDoc(id); return pop(layer) }
    await deletePages(doc, picked); picked = null; draw()
  }
  layer.onShow = refresh
  layer.beforeBack = () => { if (picked) { picked = null; draw(); return false } }
  return h('main', { class: 'screen' }, h('header', { class: 'bar' }, iconBtn('back', 'Quay lại', () => pop(layer)), title, selectBtn),
    h('div', { class: 'content' }, grid), dock)
}
