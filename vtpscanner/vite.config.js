import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'

/** Danh sách file cho service worker: bản web mở được khi không có mạng. */
const offline = () => ({
  name: 'vtp-offline',
  generateBundle(_, bundle) {
    const files = [...Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html'), './', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png']
    const version = createHash('sha256').update(JSON.stringify(Object.values(bundle).map((b) => b.code ?? b.source.length))).digest('hex').slice(0, 10)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const CACHE = 'vtp-${version}'
const FILES = ${JSON.stringify(files)}
addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => skipWaiting())))
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('vtp-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => clients.claim())))
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).catch(() => caches.match('./', { ignoreVary: true })))
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then((r) => r || fetch(e.request)))
})
` })
  },
})

export default defineConfig({
  base: './',
  build: { target: ['es2020', 'chrome87', 'safari15'], chunkSizeWarningLimit: 12000, assetsInlineLimit: 0 },
  worker: { format: 'iife' },
  plugins: [offline()],
})
