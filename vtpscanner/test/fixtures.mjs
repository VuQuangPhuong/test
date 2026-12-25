// Ảnh chụp giả lập: một công văn đặt nghiêng trên bàn, có bóng đổ, có góc thật để đối chiếu.
import { createRequire } from 'node:module'
export const { chromium, webkit } = createRequire(import.meta.url)('playwright')

export const DESKS = {
  wood: 'repeating-linear-gradient(92deg,#7a5230 0 14px,#6d4829 14px 31px,#81593a 31px 40px)',
  gray: 'radial-gradient(circle at 30% 20%,#8f959c,#5d6269)',
  light: 'linear-gradient(120deg,#cfc8bb,#b9b1a2)',
  dark: 'linear-gradient(160deg,#23262b,#101113)',
}
const paragraph = 'Căn cứ hợp đồng đã ký và biên bản hiện trường, hai bên thống nhất khối lượng kéo cáp trung thế 22 kV từ trụ tuabin số 5 đến trạm biến áp như bảng dưới đây. '

/** corners: 4 góc theo pixel. Trả về { jpg, corners chuẩn hoá }. */
export async function photo(page, { w = 1500, h = 2000, corners, desk = 'wood', shadow = true, noise = 10, paper = true }) {
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:${w}px;height:${h}px;overflow:hidden;background:${DESKS[desk]}}
    #doc{position:absolute;left:0;top:0;${paper ? '' : 'display:none;'}width:1050px;height:1485px;transform-origin:0 0;background:#f4f1ea;padding:90px 80px;font:27px/1.55 'DejaVu Serif',serif;color:#1c1c20;box-shadow:0 0 26px #0007}
    h1{font-size:40px;text-align:center;margin:34px 0}td{border:2px solid #333;padding:9px 14px}table{border-collapse:collapse;width:100%;margin:26px 0}
    #sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 35%,#0008 95%)}</style>
    <div id="doc"><b>TỔNG CÔNG TY ĐIỆN</b><h1>BIÊN BẢN NGHIỆM THU</h1><p>${paragraph.repeat(3)}</p>
    <table>${[1, 2, 3, 4, 5].map((i) => `<tr><td>${i}</td><td>Cáp 3x240 mm² đoạn ${i}</td><td>${i * 120} m</td></tr>`).join('')}</table><p>${paragraph.repeat(2)}</p>
    <p style="margin-top:40px;color:#1d3cae;font:italic 60px 'DejaVu Serif'">Nguyễn A</p></div>${shadow ? '<div id="sh"></div>' : ''}<canvas id="n" width="${w}" height="${h}" style="position:absolute;inset:0"></canvas>`)
  await page.evaluate(({ corners, noise }) => {
    // Nghiệm phép chiếu 1050x1485 → 4 góc
    const src = [[0, 0], [1050, 0], [1050, 1485], [0, 1485]], A = [], b = []
    src.forEach(([x, y], i) => { const [X, Y] = corners[i]; A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X); A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y) })
    for (let i = 0; i < 8; i++) { let p = i; for (let r = i; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]];[b[i], b[p]] = [b[p], b[i]]
      for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] } }
    const m = b.map((v, i) => v / A[i][i])
    document.getElementById('doc').style.transform = `matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,1)`
    const c = document.getElementById('n'), g = c.getContext('2d'), d = g.createImageData(c.width, c.height)
    let s = 7
    for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const v = (s >> 16) & 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = noise }
    g.putImageData(d, 0, 0)
  }, { corners, noise })
  const jpg = await page.screenshot({ type: 'jpeg', quality: 90 })
  return { jpg, corners: corners.map(([x, y]) => ({ x: x / w, y: y / h })) }
}
export const SHOTS = [
  { name: 'gỗ, nghiêng phải', desk: 'wood', corners: [[250, 260], [1240, 200], [1330, 1700], [150, 1620]] },
  { name: 'xám, xoay 12°', desk: 'gray', corners: [[420, 230], [1290, 420], [1040, 1690], [170, 1490]] },
  { name: 'bàn sáng màu, ít tương phản', desk: 'light', corners: [[220, 240], [1280, 270], [1300, 1720], [190, 1740]] },
  { name: 'bàn tối, chụp thấp', desk: 'dark', corners: [[380, 400], [1130, 390], [1360, 1650], [140, 1660]] },
  { name: 'A3 ngang, chiếm gần hết khung', desk: 'gray', w: 2000, h: 1500, corners: [[1890, 110], [1930, 1390], [70, 1410], [120, 90]] },
  { name: 'giấy nằm ngang', desk: 'wood', w: 2000, h: 1500, corners: [[1700, 260], [1760, 1200], [280, 1240], [330, 230]] },
]
