// Dùng thẳng REST của Supabase để hàm nhẹ và không phụ thuộc gói ngoài.
export const URL_ = Deno.env.get('SUPABASE_URL')!;
// Ưu tiên khóa secret kiểu mới (SUPABASE_SECRET_KEYS), vẫn chạy được với service_role kiểu cũ.
function serverKey(): string {
  try {
    const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    const v = k.default ?? Object.values(k)[0];
    if (typeof v === 'string' && v) return v;
  } catch { /* dùng khóa cũ bên dưới */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}
const KEY = serverKey();
const ORIGINS = (Deno.env.get('APP_ORIGINS') ?? '*').split(',').map((s) => s.trim());

export function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? '';
  return {
    'access-control-allow-origin': ORIGINS.includes('*') ? '*' : ORIGINS.includes(o) ? o : ORIGINS[0]!,
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS', vary: 'origin',
    'x-robots-tag': 'noindex, nofollow, noimageindex', 'cache-control': 'no-store',
  };
}
export const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'content-type': 'application/json' } });
export class Fail extends Error { constructor(public code: string, message: string, public status = 400) { super(message); } }

export async function rest<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...(init.prefer ? { prefer: init.prefer } : {}) } });
  if (!r.ok) { console.error('rest', r.status, path.split('?')[0], await r.text()); throw new Fail('server', 'Máy chủ đang bận, thử lại sau.', 500); }
  const t = await r.text();
  return (t ? JSON.parse(t) : null) as T;
}
/** PostgREST trả tối đa 1.000 dòng mỗi lần. */
export async function restAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let off = 0; ; off += 1000) { const p = await rest<T[]>(`${path}&limit=1000&offset=${off}`); out.push(...p); if (p.length < 1000) return out; }
}
export const rpc = <T>(fn: string, args: unknown) => rest<T>(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
export async function storage(path: string, body: unknown): Promise<Response> {
  return fetch(`${URL_}/storage/v1/${path}`, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
}
export async function userOf(req: Request): Promise<{ id: string; family: string; role: string }> {
  const auth = req.headers.get('authorization') ?? '';
  const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, authorization: auth } });
  if (!r.ok) throw new Fail('auth', 'Cần đăng nhập.', 401);
  const u = await r.json() as { id: string };
  const m = (await rest<{ family_id: string; role: string }[]>(`members?user_id=eq.${encodeURIComponent(u.id)}&select=family_id,role`))[0];
  if (!m) throw new Fail('auth', 'Tài khoản chưa thuộc gia đình nào.', 403);
  return { id: u.id, family: m.family_id, role: m.role };
}
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export async function sign(s: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode('vtp-session:' + KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
export function same(a: string, b: string): boolean { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
/** Dấu vết người gọi, đã băm – không lưu địa chỉ IP thô. */
export const who = (req: Request) => sha('who:' + KEY.slice(-12) + (req.headers.get('x-forwarded-for') ?? 'x').split(',')[0]!.trim()).then((s) => s.slice(0, 32));

export function serve(fn: (req: Request, body: Record<string, unknown>) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    try {
      if (req.method !== 'POST') throw new Fail('method', 'Chỉ nhận POST.', 405);
      const body = await req.json().catch(() => { throw new Fail('body', 'Dữ liệu gửi lên không hợp lệ.'); });
      return json(req, await fn(req, body));
    } catch (e) {
      if (e instanceof Fail) return json(req, { error: e.code, message: e.message }, e.status);
      console.error(e);
      return json(req, { error: 'server', message: 'Máy chủ gặp lỗi.' }, 500);
    }
  });
}
export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
export const idOk = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
