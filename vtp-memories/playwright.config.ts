import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, fullyParallel: true, workers: process.env.CI ? 2 : 5, reporter: [['list']], retries: 0,
  use: { baseURL: 'http://127.0.0.1:4173/', viewport: { width: 1366, height: 820 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' },
  webServer: [
    { command: 'npx vite preview --port 4173 --host 127.0.0.1', url: 'http://127.0.0.1:4173/', reuseExistingServer: true },
    { command: 'npx vite build --outDir dist-vercel --logLevel error && node e2e/vercel-server.mjs', env: { VTP_VERCEL: '1' }, url: 'http://127.0.0.1:4174/', reuseExistingServer: !process.env.CI },
  ],
});
