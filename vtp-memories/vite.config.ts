import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH do GitHub Actions truyền vào: /ten-repo/ hoặc / khi dùng tên miền riêng.
const base = process.env.BASE_PATH ?? '/';
export default defineConfig({
  base,
  // Bản chạy trên Vercel dùng cổng chia sẻ /api của chính trang đó.
  define: { 'import.meta.env.VITE_ON_VERCEL': JSON.stringify(process.env.VERCEL || process.env.VTP_VERCEL ? '1' : '') },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [
    react(), tailwindcss(),
    VitePWA({
      strategies: 'injectManifest', srcDir: 'src', filename: 'sw.ts', injectRegister: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png}', '**/*-{vietnamese,latin}-*.woff2'], globIgnores: process.env.VTP_LOCAL ? [] : ['**/heic-to*'], maximumFileSizeToCacheInBytes: 4_000_000 },
      manifest: {
        id: base, name: 'VTP Memories – Chuyện nhà mình', short_name: 'VTP Memories', description: 'Lưu giữ từng khoảnh khắc, kể lại cả một hành trình.', lang: 'vi', dir: 'ltr',
        start_url: base, scope: base, display: 'standalone', orientation: 'any', background_color: '#FAF7F2', theme_color: '#FAF7F2', categories: ['photo', 'lifestyle'],
        icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
        shortcuts: [{ name: 'Thêm ảnh', url: `${base}#/them` }, { name: 'Trình chiếu', url: `${base}#/trinh-chieu` }],
        share_target: { action: `${base}share-target`, method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'media', accept: ['image/*', 'video/mp4', 'video/quicktime', '.heic', '.heif'] }] } },
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
