// Tạo bộ icon PNG từ icon.svg bằng Chromium của Playwright: node tools/make-icons.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('@playwright/test');
const svg = readFileSync('public/icons/icon.svg', 'utf8'), b = await chromium.launch(), p = await b.newPage();
for (const [name, size, pad, radius] of [['icon-192', 192, 0, 1], ['icon-512', 512, 0, 1], ['maskable-512', 512, 0.09, 0], ['apple-touch-icon', 180, 0, 0]]) {
  const s = radius ? svg : svg.replace('rx="112"', 'rx="0"');
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<body style="margin:0;background:${radius ? 'transparent' : '#5A4438'}"><div style="padding:${pad * size}px">${s.replace('<svg ', `<svg width="${size - 2 * pad * size}" height="${size - 2 * pad * size}" style="display:block" `)}</div>`);
  await p.screenshot({ path: `public/icons/${name}.png`, omitBackground: !!radius });
}
await b.close();
