import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test';

/** Khối EXIF tối giản: đủ cho ngày chụp, múi giờ, hướng xoay, GPS, tên máy. */
export function exif(o: { date?: string; offset?: string; orientation?: number; gps?: [number, number]; model?: string }): Buffer {
  type E = { tag: number; type: number; count: number; data: Buffer };
  const asc = (tag: number, s: string): E => ({ tag, type: 2, count: s.length + 1, data: Buffer.from(s + '\0', 'latin1') });
  const u16 = (tag: number, v: number): E => { const d = Buffer.alloc(4); d.writeUInt16BE(v); return { tag, type: 3, count: 1, data: d }; };
  const u32 = (tag: number, v: number): E => { const d = Buffer.alloc(4); d.writeUInt32BE(v); return { tag, type: 4, count: 1, data: d }; };
  const dms = (tag: number, v: number): E => { const d = Buffer.alloc(24), a = Math.abs(v), g = Math.floor(a), m = Math.floor((a - g) * 60), s = Math.round(((a - g) * 60 - m) * 6000); [g, 1, m, 1, s, 100].forEach((x, i) => d.writeUInt32BE(x, i * 4)); return { tag, type: 5, count: 3, data: d }; };
  const ifd = (es: E[], at: number) => { es.sort((a, b) => a.tag - b.tag); const head = Buffer.alloc(2 + es.length * 12 + 4); head.writeUInt16BE(es.length); let off = at + head.length; const extra: Buffer[] = []; es.forEach((e, i) => { const p = 2 + i * 12; head.writeUInt16BE(e.tag, p); head.writeUInt16BE(e.type, p + 2); head.writeUInt32BE(e.count, p + 4); if (e.data.length <= 4) e.data.copy(head, p + 8); else { head.writeUInt32BE(off, p + 8); const d = e.data.length % 2 ? Buffer.concat([e.data, Buffer.alloc(1)]) : e.data; extra.push(d); off += d.length; } }); return Buffer.concat([head, ...extra]); };
  const main = (a: number, b: number): E[] => [asc(0x10f, 'HONOR'), asc(0x110, o.model ?? 'TEST-CAM'), u16(0x112, o.orientation ?? 1), u32(0x8769, a), ...(o.gps ? [u32(0x8825, b)] : [])];
  const ex: E[] = [...(o.date ? [asc(0x9003, o.date)] : []), ...(o.offset ? [asc(0x9011, o.offset)] : []), u16(0xa001, 1)];
  const l0 = ifd(main(0, 0), 8).length, e1 = ifd(ex, 8 + l0), a = 8 + l0, b = a + e1.length;
  const g = o.gps ? ifd([asc(1, o.gps[0] < 0 ? 'S' : 'N'), dms(2, o.gps[0]), asc(3, o.gps[1] < 0 ? 'W' : 'E'), dms(4, o.gps[1])], b) : Buffer.alloc(0);
  const tiff = Buffer.concat([Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]), ifd(main(a, b), 8), e1, g]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), h = Buffer.from([0xff, 0xe1, 0, 0]); h.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([h, body]);
}
export interface Shot { name: string; w?: number; h?: number; hue?: number; ex?: Parameters<typeof exif>[0]; mtime?: number }
/** Vẽ ảnh JPEG thật trong trình duyệt; mỗi ảnh có hoa văn riêng để không bị coi là gần giống. */
export async function jpegs(page: Page, shots: Shot[]): Promise<{ name: string; mimeType: string; buffer: Buffer }[]> {
  const b64 = await page.evaluate(async (list) => Promise.all(list.map(async (s, n) => {
    const w = s.w ?? 640, h = s.h ?? 480, c = new OffscreenCanvas(w, h), x = c.getContext('2d')!; let r = (s.hue ?? n) * 2654435761 + 12345;
    const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    x.fillStyle = `hsl(${(s.hue ?? n * 37) % 360} 45% 70%)`; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) { x.fillStyle = `hsl(${rnd() * 360} 50% ${20 + rnd() * 70}%)`; x.fillRect(rnd() * w, rnd() * h, (rnd() * w) / 3, (rnd() * h) / 3); }
    x.fillStyle = '#f00'; x.fillRect(0, 0, w / 8, h / 8); // góc trên-trái đánh dấu hướng
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t);
  })), shots.map(({ w, h, hue }) => ({ w, h, hue })));
  return shots.map((s, i) => { const j = Buffer.from(b64[i]!, 'base64'); return { name: s.name, mimeType: 'image/jpeg', buffer: s.ex ? Buffer.concat([j.subarray(0, 2), exif(s.ex), j.subarray(2)]) : j }; });
}
export async function fresh(page: Page, child?: { name: string; birth: string }) {
  await page.goto('/'); await page.getByRole('button', { name: 'Bắt đầu cuốn album' }).click();
  if (child) { await page.getByLabel('Tên con').fill(child.name); await page.getByLabel('Ngày sinh của con').fill(child.birth); await page.getByRole('button', { name: 'Tạo sẵn 16 album' }).click(); }
  else await page.getByRole('button', { name: 'Bắt đầu từ trang trắng' }).click();
  await expect(page.getByRole('link', { name: 'Tìm kiếm' })).toBeVisible();
}
export async function newAlbum(page: Page, title: string) {
  await page.goto('/#/album'); await page.getByRole('button', { name: /Tạo album/ }).first().click(); await page.getByLabel('Tên album').fill(title); await page.locator('dialog').getByRole('button', { name: 'Tạo album' }).click(); await expect(page.locator('h1')).toHaveText(title);
  return page.url().match(/album\/([^?]+)/)![1]!;
}
export async function upload(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[], albumId?: string) {
  await page.goto(`/#/them${albumId ? `?album=${albumId}` : ''}`); await page.waitForTimeout(150);
  await page.getByTestId('file').setInputFiles(files); await expect(page.getByText(`Đã xong ${files.length}/${files.length}`)).toBeVisible({ timeout: 55_000 });
}
/** Đọc thẳng kho dữ liệu trên máy để đối chiếu. */
export const rows = <T = Record<string, unknown>>(page: Page, table: string, name = 'vtp-memories'): Promise<T[]> => page.evaluate(([n, t]) => new Promise((ok, no) => { const r = indexedDB.open(n!); r.onerror = () => no(r.error); r.onsuccess = () => { const d = r.result, q = d.transaction(t!).objectStore(t!).getAll(); q.onsuccess = () => { ok(q.result as never); d.close(); }; }; }), [name, table]);

export const SB = { url: process.env.SB_URL, anon: process.env.SB_ANON, service: process.env.SB_SERVICE };
export async function device(browser: Browser, o: Parameters<Browser['newContext']>[0] = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4173/', viewport: { width: 1366, height: 820 }, serviceWorkers: 'block', ...o });
  await ctx.addInitScript(([u, k]) => localStorage.setItem('vtp.cloud', JSON.stringify({ url: u, key: k })), [SB.url!, SB.anon!]);
  return { ctx, page: await ctx.newPage() };
}
