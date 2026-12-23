// Vẽ biểu tượng và màn hình chờ cho web, Android, iOS từ một hình SVG duy nhất.
// Chạy: node tools/make-icons.mjs  (cần Playwright + Chromium)
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')

// Tờ giấy giữa bốn dấu góc, vạch quét đỏ
const corner = (x, y, sx, sy) => `<path d="M${x} ${y + 15 * sy}V${y}H${x + 15 * sx}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
const mark = `${corner(22, 18, 1, 1)}${corner(78, 18, -1, 1)}${corner(22, 82, 1, -1)}${corner(78, 82, -1, -1)}
<rect x="33" y="28" width="34" height="44" rx="2.5" fill="#fff"/>
<path d="M39.500 37H60.500M39.500 43.500H55M39.500 62.500H52" stroke="#9fb0ee" stroke-width="3" stroke-linecap="round"/>
<rect x="16" y="50.500" width="68" height="5" rx="2.500" fill="#d3242f"/>`
const svg = (size, { bg = '#2440c8', scale = 1, round = 0, w = size, h = size } = {}) => {
  const s = (Math.min(w, h) * scale) / 100
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${bg ? `<rect width="${w}" height="${h}" rx="${round * size}" fill="${bg}"/>` : ''}<g transform="translate(${w / 2 - 50 * s} ${h / 2 - 50 * s}) scale(${s})">${mark}</g></svg>`
}
const browser = await chromium.launch()
const page = await browser.newPage()
async function png(path, w, h, markup) {
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${markup}`)
  writeFileSync(path, await page.screenshot({ omitBackground: true }))
}
mkdirSync('public', { recursive: true })
for (const s of [180, 192, 512]) await png(`public/icon-${s}.png`, s, s, svg(s, { scale: 0.86 }))

const res = 'android/app/src/main/res'
if (existsSync(res)) {
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const s = 48 * k, f = 108 * k
    await png(`${res}/mipmap-${d}/ic_launcher.png`, s, s, svg(s, { round: 0.2 }))
    await png(`${res}/mipmap-${d}/ic_launcher_round.png`, s, s, svg(s, { round: 0.5, scale: 0.8 }))
    await png(`${res}/mipmap-${d}/ic_launcher_foreground.png`, f, f, svg(f, { bg: null, scale: 0.6 }))
  }
  writeFileSync(`${res}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2440C8</color>\n</resources>\n')
  for (const dir of readdirSync(res).filter((d) => d.startsWith('drawable'))) {
    if (!existsSync(`${res}/${dir}/splash.png`)) continue
    const land = dir.includes('land')
    const [a, b] = { mdpi: [480, 320], hdpi: [800, 480], xhdpi: [1280, 720], xxhdpi: [1600, 960], xxxhdpi: [1920, 1280] }[dir.split('-').pop()] ?? [480, 320]
    const [w, h] = land || dir === 'drawable' ? [a, b] : [b, a]
    await png(`${res}/${dir}/splash.png`, w, h, svg(0, { w, h, scale: 0.36 }))
  }
}
const ios = 'ios/App/App/Assets.xcassets'
if (existsSync(ios)) {
  await png(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024, svg(1024, { scale: 0.86 }))
  for (const f of readdirSync(`${ios}/Splash.imageset`).filter((x) => x.endsWith('.png'))) await png(`${ios}/Splash.imageset/${f}`, 1366, 1366, svg(0, { w: 1366, h: 1366, scale: 0.22 }))
}
await browser.close()
