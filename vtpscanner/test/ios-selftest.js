// Chỉ dùng khi kiểm thử: CI chèn file này vào bản dành cho máy ảo iPhone (không có trong .ipa).
// Tự bấm: lấy ảnh → tạo tài liệu → lưu PDF có mật khẩu → mở bảng chia sẻ.
const log = (m) => console.log('SELFTEST ' + m)
const until = async (what, fn) => { for (let i = 0; i < 160; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 250)) } throw new Error('Quá giờ: ' + what) }
const btn = (t) => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.disabled && (b.getAttribute('aria-label') === t || b.textContent.trim() === t)).at(-1)
const tap = async (t) => (await until('nút ' + t, () => btn(t))).click()
const idle = () => until('xử lý xong', () => !document.querySelector('.blocker'))
async function photo() {
  const c = document.createElement('canvas'); c.width = 1500; c.height = 2000
  const g = c.getContext('2d'); g.fillStyle = '#5b3b22'; g.fillRect(0, 0, 1500, 2000)
  g.fillStyle = '#f3f0e8'; g.beginPath(); g.moveTo(250, 260); g.lineTo(1240, 200); g.lineTo(1330, 1700); g.lineTo(150, 1620); g.fill()
  g.fillStyle = '#222'; g.font = '60px sans-serif'; for (let i = 0; i < 9; i++) g.fillText('Biên bản nghiệm thu', 380, 480 + i * 120)
  return new Promise((ok) => c.toBlob((b) => ok(new File([b], 'anh.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.9))
}
addEventListener('load', async () => {
  try {
    const file = await photo(), real = HTMLInputElement.prototype.click
    HTMLInputElement.prototype.click = function () {
      if (this.type !== 'file') return real.call(this)
      const d = new DataTransfer(); d.items.add(file); this.files = d.files; this.dispatchEvent(new Event('change'))
    }
    await tap('Lấy từ ảnh'); await until('trang', () => document.querySelector('.page img')?.naturalWidth > 100); await idle(); log('trang ok')
    await tap('Xuất / Gửi'); const lock = await until('khoá', () => document.querySelector('#x-lock')); lock.click()
    document.querySelector('#x-pass').value = 'Matkhau@2026'; document.querySelector('#x-name').value = 'Biên bản 22 kV'
    await tap('Lưu vào máy'); log(await until('đã lưu', () => document.querySelector('.toast')?.textContent)); await idle()
    log('XONG'); await tap('Chia sẻ')
  } catch (e) { log('HỎNG ' + e.message) }
})
