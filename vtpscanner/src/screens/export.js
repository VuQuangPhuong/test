import { h, icon, sheet, chips, busy, toast } from '../ui.js'
import { buildFiles, saveFiles, shareFiles, emailFiles, PAPERS, QUALITIES } from '../lib/output.js'

const FORMATS = [{ id: 'pdf', label: 'PDF' }, { id: 'jpg', label: 'JPG' }, { id: 'png', label: 'PNG' }]
const load = () => { try { return JSON.parse(localStorage.vtpExport) } catch { return {} } }

export async function exportSheet(doc, pageIds) {
  const o = { format: 'pdf', paper: 'a4', quality: 'mid', margin: false, ...load() }
  let files, key // dùng lại file đã dựng nếu tuỳ chọn không đổi
  await sheet(pageIds.length === doc.pages.length ? 'Xuất tài liệu' : `Xuất ${pageIds.length} trang`, () => {
    const name = h('input', { type: 'text', maxlength: '80', id: 'x-name', autocomplete: 'off' })
    name.value = doc.name
    const ext = h('span', { class: 'ext' })
    const lock = h('input', { type: 'checkbox', role: 'switch', id: 'x-lock', onChange: sync })
    const pass = h('input', { type: 'password', id: 'x-pass', autocomplete: 'new-password', maxlength: '64', placeholder: 'Mật khẩu mở file', 'aria-label': 'Mật khẩu mở file', onInput: () => { err.textContent = '' } })
    const eye = h('button', { type: 'button', class: 'link', onClick: () => { pass.type = pass.type === 'password' ? 'text' : 'password'; eye.textContent = pass.type === 'password' ? 'Hiện' : 'Ẩn' } }, 'Hiện')
    const err = h('p', { class: 'err', role: 'alert' })
    const passRow = h('div', { class: 'pass' }, h('div', { class: 'field' }, pass, eye), err, h('p', { class: 'note' }, 'Mã hoá AES-256. Quên mật khẩu thì không mở lại được file này, nhưng bản quét trong ứng dụng vẫn còn.'))
    const margin = h('input', { type: 'checkbox', role: 'switch', id: 'x-margin', onChange: () => { o.margin = margin.checked } })
    margin.checked = o.margin
    const pdfOnly = h('div', { class: 'pdf-only' },
      h('div', { class: 'opt' }, h('span', { class: 'lbl' }, 'Khổ giấy'), chips(PAPERS, o.paper, (id) => { o.paper = id; sync() }, 'Khổ giấy')),
      h('label', { class: 'switch', for: 'x-margin' }, h('span', {}, 'Chừa lề trắng 10 mm'), margin),
      h('label', { class: 'switch', for: 'x-lock' }, h('span', {}, 'Đặt mật khẩu'), lock), passRow)
    function sync() {
      ext.textContent = '.' + o.format
      pdfOnly.hidden = o.format !== 'pdf'
      margin.parentElement.hidden = o.paper === 'fit'
      passRow.hidden = !lock.checked
      if (lock.checked && !pass.value) pass.focus()
    }
    async function run(act) {
      const locked = o.format === 'pdf' && lock.checked
      if (locked && pass.value.length < 4) { err.textContent = 'Mật khẩu cần ít nhất 4 ký tự.'; pass.focus(); return }
      // PDF chuẩn hoá Unicode khác nhau giữa các trình đọc: chỉ nhận ký tự không dấu cho chắc
      if (locked && !/^[\x20-\x7e]+$/.test(pass.value)) { err.textContent = 'Dùng chữ không dấu, số và ký hiệu để mở được trên mọi máy.'; pass.focus(); return }
      localStorage.vtpExport = JSON.stringify(o)
      const title = name.value.trim() || doc.name
      const opts = { ...o, password: locked ? pass.value : '' }
      const k = JSON.stringify([title, opts])
      const message = await busy('Đang tạo file…', async (say) => {
        if (k !== key) { files = await buildFiles(title, pageIds, opts, (i, n) => say(`Đang tạo trang ${i}/${n}…`)); key = k }
        say(act === 'save' ? 'Đang lưu…' : 'Đang mở…')
        return (await { save: saveFiles, share: shareFiles, mail: (f, t) => emailFiles(f, t, locked) }[act](files, title)) ?? ''
      })
      if (message) toast(message)
    }
    sync()
    return [
      h('label', { class: 'lbl', for: 'x-name' }, 'Tên file'), h('div', { class: 'field' }, name, ext),
      h('div', { class: 'opt' }, h('span', { class: 'lbl' }, 'Định dạng'), chips(FORMATS, o.format, (id) => { o.format = id; sync() }, 'Định dạng')),
      h('div', { class: 'opt' }, h('span', { class: 'lbl' }, 'Chất lượng'), chips(QUALITIES, o.quality, (id) => { o.quality = id }, 'Chất lượng')),
      pdfOnly,
      h('div', { class: 'send-row' },
        h('button', { type: 'button', class: 'btn', onClick: () => run('save') }, icon('save', 20), 'Lưu vào máy'),
        h('button', { type: 'button', class: 'btn', onClick: () => run('mail') }, icon('mail', 20), 'Gửi email'),
        h('button', { type: 'button', class: 'btn primary', onClick: () => run('share') }, icon('send', 20), 'Chia sẻ')),
    ]
  })
}
