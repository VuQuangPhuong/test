// Tạo assets/icon.png: node assets/make-icon.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(`<body style="margin:0"><svg width="512" height="512" viewBox="0 0 512 512">
  <rect x="16" y="16" width="480" height="480" rx="96" fill="#0a5f54"/>
  <rect x="112" y="150" width="200" height="262" rx="14" fill="#8fc7bc" transform="rotate(-12 212 281)"/>
  <rect x="190" y="108" width="216" height="290" rx="14" fill="#fff"/>
  <path d="M346 226a56 56 0 1 0 6 54M352 190v42h-42" fill="none" stroke="#0a5f54" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
  await p.screenshot({ path: `${__dirname}/icon.png`, omitBackground: true }); await b.close();
})();
