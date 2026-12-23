import { getOriginal, getPage } from './store.js'
import { renderPage, makeCanvas, toBlob, freeCanvas } from './vision.js'

// Đơn vị mm trên khổ A4 dọc 210 × 297
const CARD = { w: 85.6, h: 53.98 }
export const LAYOUTS = [
  { id: 'card', label: 'CCCD 2 mặt, cỡ thật', cells: [{ x: 62.2, y: 70, ...CARD }, { x: 62.2, y: 150, ...CARD }], card: true },
  { id: 'rows', label: '2 ảnh trên dưới', cells: [{ x: 12, y: 12, w: 186, h: 133 }, { x: 12, y: 152, w: 186, h: 133 }] },
  { id: 'cols', label: '2 ảnh cạnh nhau', cells: [{ x: 12, y: 60, w: 90, h: 177 }, { x: 108, y: 60, w: 90, h: 177 }] },
  { id: 'grid', label: '4 ảnh', cells: [{ x: 12, y: 12, w: 90, h: 133 }, { x: 108, y: 12, w: 90, h: 133 }, { x: 12, y: 152, w: 90, h: 133 }, { x: 108, y: 152, w: 90, h: 133 }] },
]
const DPMM = 3508 / 297

export async function makeCollage(pageIds, layout) {
  const out = makeCanvas(210 * DPMM, 3508)
  const g = out.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height)
  g.imageSmoothingQuality = 'high'
  for (let i = 0; i < pageIds.length; i++) {
    const cell = layout.cells[i]
    const c = await renderPage(await getPage(pageIds[i]), await getOriginal(pageIds[i]), 2200)
    // Thẻ chụp dọc được xoay ngang cho khớp ô
    const turn = layout.card && c.height > c.width
    const cw = turn ? c.height : c.width, ch = turn ? c.width : c.height
    const k = Math.min(cell.w / cw, cell.h / ch)
    const w = cw * k * DPMM, h = ch * k * DPMM
    g.save()
    g.translate((cell.x + cell.w / 2) * DPMM, (cell.y + cell.h / 2) * DPMM)
    if (turn) { g.rotate(-Math.PI / 2); g.drawImage(c, -h / 2, -w / 2, h, w) } else g.drawImage(c, -w / 2, -h / 2, w, h)
    g.restore()
    freeCanvas(c)
  }
  const blob = await toBlob(out, 'image/jpeg', 0.94)
  freeCanvas(out)
  return blob
}
