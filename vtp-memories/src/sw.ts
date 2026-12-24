/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheFirst } from 'workbox-strategies';
declare const self: ServiceWorkerGlobalScope;

self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/* Nhận ảnh từ menu Chia sẻ của Android: cất tạm rồi mở màn hình Thêm ảnh. */
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  e.respondWith((async () => {
    const form = await e.request.formData(), c = await caches.open('vtp-share');
    const files = form.getAll('media').filter((f): f is File => f instanceof File && f.size > 0);
    await Promise.all(files.map((f, i) => c.put(`/shared/${Date.now()}-${i}`, new Response(f, { headers: { 'content-type': f.type, 'x-name': encodeURIComponent(f.name), 'x-mtime': String(f.lastModified) } }))));
    return Response.redirect(`${url.pathname.replace(/share-target$/, '')}#/them?chia-se=${files.length}`, 303);
  })());
});

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

/* Ảnh đã ký URL: lưu theo đường dẫn, bỏ token để lần sau không tải lại. Không lưu bản gốc. */
registerRoute(({ url }) => /\/storage\/v1\/object\/sign\/family\/.+\/(thumb|preview|fhd)$/.test(url.pathname), new CacheFirst({
  cacheName: 'vtp-media', matchOptions: { ignoreVary: true },
  plugins: [{ cacheKeyWillBeUsed: async ({ request }) => { const u = new URL(request.url); return u.origin + u.pathname; }, cacheWillUpdate: async ({ response }) => (response.status === 200 ? response : null) }, new ExpirationPlugin({ maxEntries: 4000, maxAgeSeconds: 60 * 86400, purgeOnQuotaError: true })],
}));
