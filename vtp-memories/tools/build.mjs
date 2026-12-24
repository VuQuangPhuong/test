// Gộp lõi TypeScript thành một file .mjs để công cụ chạy bằng Node thuần, không cần cài cả dự án.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
await build({ root, configFile: false, logLevel: 'warn', publicDir: false, resolve: { alias: { '@': root + 'src' } }, ssr: { noExternal: true }, build: { ssr: true, target: 'node20', outDir: 'tools/sync-agent', emptyOutDir: false, minify: false, rollupOptions: { input: root + 'tools/core.ts', output: { entryFileNames: 'core.mjs', format: 'es' } } } });
console.log('Đã tạo tools/sync-agent/core.mjs');
