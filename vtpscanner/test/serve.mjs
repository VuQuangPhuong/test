import { build, preview } from 'vite'
import { writeFileSync, rmSync } from 'node:fs'
/** Bản build riêng cho kiểm thử, có thêm trang test-hook.html lộ các hàm xử lý ảnh. */
export async function serve() {
  writeFileSync('test-hook.html', `<!doctype html><script type="module">
import * as v from './src/lib/vision.js'; import * as g from './src/lib/geometry.js'; import * as o from './src/lib/output.js'; import * as s from './src/lib/store.js'; import * as c from './src/lib/scan.js'
window.vtp = { ...v, ...g, ...o, ...s, ...c }</script>`)
  const outDir = 'out/test-' + process.pid
  try { await build({ logLevel: 'error', build: { outDir, emptyOutDir: true, rollupOptions: { input: ['index.html', 'test-hook.html'] } } }) } finally { rmSync('test-hook.html', { force: true }) }
  const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
  return { url: server.resolvedUrls.local[0], close: () => { server.httpServer.close(); rmSync(outDir, { recursive: true, force: true }) } }
}
