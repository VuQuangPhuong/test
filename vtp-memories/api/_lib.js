// Phần dùng chung cho các hàm chạy trên Vercel. Viết bằng JavaScript thuần để không phụ thuộc bản TypeScript của Vercel.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { get, put } from '@vercel/blob';

export class Fail extends Error { constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; } }
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
export const guard = (f) => async (req) => {
  try { return await f(req); } catch (e) {
    if (e instanceof Fail) return json({ error: e.code, message: e.message }, e.status);
    const n = e?.constructor?.name ?? '';
    console.error('vtp', n, e?.message);
    // Gói miễn phí dùng hết hạn mức thì Vercel khóa kho 30 ngày chứ không tính tiền.
    if (/Suspended|RateLimited/.test(n)) return json({ error: 'quota', message: 'Kho ảnh miễn phí tháng này đã dùng hết hạn mức.' }, 503);
    return json({ error: 'server', message: 'Máy chủ đang bận, thử lại sau ít phút.' }, 500);
  }
};
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const same = (a, b) => { const x = Buffer.from(sha(String(a))), y = Buffer.from(sha(String(b))); return timingSafeEqual(x, y); };
export const newId = (n = 24) => randomBytes(n).toString('hex');
export const pinHash = (pin, salt = newId(12)) => `${salt}.${scryptSync(pin, salt, 32).toString('hex')}`;
export const pinOk = (pin, h) => same(pinHash(pin, h.split('.')[0]), h);

const password = () => process.env.VTP_PASSWORD ?? '';
export const setup = () => ({ blob: !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID), password: password().length >= 10 });
export const sign = (s) => createHmac('sha256', createHash('sha256').update('vtp-url:' + password()).digest()).update(s).digest('base64url').slice(0, 32);

/** Chặn dò mã trong phạm vi một máy chủ đang chạy. Đường link vốn đã là chuỗi ngẫu nhiên 192 bit, đây là lớp thêm. */
const tries = new Map();
export function limit(key, max, ms) {
  const now = Date.now(), t = tries.get(key);
  if (tries.size > 5000) tries.clear();
  if (t && t.until > now && t.n >= max) throw new Fail('locked', 'Nhập sai quá nhiều lần. Thử lại sau 15 phút.', 429);
  return { bad: () => tries.set(key, t && t.until > now ? { n: t.n + 1, until: t.until } : { n: 1, until: now + ms }), good: () => tries.delete(key) };
}
const decode = (s) => { try { return decodeURIComponent(s); } catch { return ''; } };
export async function owner(req) {
  const s = setup();
  if (!s.password) throw new Fail('setup', 'Chưa đặt VTP_PASSWORD (ít nhất 10 ký tự) trên Vercel.', 503);
  if (!s.blob) throw new Fail('setup', 'Chưa tạo kho Blob trên Vercel.', 503);
  const l = limit('owner:' + (req.headers.get('x-forwarded-for') ?? '').split(',')[0], 12, 15 * 60e3);
  if (!same(decode(req.headers.get('x-vtp-key') ?? ''), password())) { l.bad(); await new Promise((r) => setTimeout(r, 600)); throw new Fail('password', 'Mật khẩu chia sẻ chưa đúng.', 401); }
  l.good();
}

/* ---------- Kho Blob, luôn ở chế độ private ---------- */
export async function readJson(path) {
  const r = await get(path, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
}
export const writeJson = (path, data, o = {}) => put(path, JSON.stringify(data), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60, ...o });
export const idOk = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s);
export const photoPath = (id, v) => `p/${id}/${v}`;
export const linkPath = (token) => `l/${sha(token)}.json`;
