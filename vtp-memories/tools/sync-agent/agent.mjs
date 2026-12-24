#!/usr/bin/env node
// VTP Sync Agent. Chỉ ĐỌC thư mục được chỉ định: không sửa, đổi tên, di chuyển hay xóa file nào.
import { createInterface } from 'node:readline/promises';
import { watch } from 'node:fs';
import { appendFile, chmod, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { albumFolder, childFor, dHash, readExif, resolveTaken, sha256Hex, suggestTemplates, tagsFor, tidyName } from './core.mjs';

const DIR = process.env.VTP_SYNC_HOME ?? (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'VTP Sync') : join(homedir(), '.vtp-sync'));
const CFG = join(DIR, 'config.json'), SEEN = join(DIR, 'seen.json'), LOG = join(DIR, 'agent.log'), MAP = join(DIR, 'albums.json');
const IMG = /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i, VID = /\.(mp4|mov|m4v)$/i;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif', '.gif': 'image/gif', '.avif': 'image/avif', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime' };
const load = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
async function save(f, v) { await mkdir(DIR, { recursive: true }); const t = f + '.tmp'; await writeFile(t, JSON.stringify(v, null, 1), { mode: 0o600 }); await rename(t, f); await chmod(f, 0o600).catch(() => {}); }
const log = async (...a) => { const l = `${new Date().toLocaleString('vi-VN')}  ${a.join(' ')}`; console.log(l); await mkdir(DIR, { recursive: true }); await appendFile(LOG, l + '\n').catch(() => {}); };
let cfg = await load(CFG, null), token = null, exp = 0, family = null;
const seen = await load(SEEN, {}), map = await load(MAP, {}), touched = new Set();

async function auth(grant, body) {
  const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: cfg.key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.msg ?? j.error_description ?? 'Đăng nhập không thành công'), { auth: r.status < 500 });
  token = j.access_token; exp = Date.now() + (j.expires_in - 90) * 1000; cfg.refresh = j.refresh_token; cfg.user = j.user.id; await save(CFG, cfg);
}
async function api(path, o = {}) {
  if (Date.now() > exp) await auth('refresh_token', { refresh_token: cfg.refresh });
  const r = await fetch(cfg.url + path, { ...o, headers: { apikey: cfg.key, authorization: `Bearer ${token}`, ...(o.json ? { 'content-type': 'application/json' } : {}), ...o.headers }, body: o.json ? JSON.stringify(o.json) : o.body });
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${(await r.text()).slice(0, 200)}`), { status: r.status });
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
async function whoami() {
  const m = (await api(`/rest/v1/members?user_id=eq.${cfg.user}&select=family_id,role`))[0];
  if (!m || !['owner', 'editor'].includes(m.role)) throw new Error('Tài khoản này không có quyền thêm ảnh.');
  family = m.family_id;
}
const base = () => ({ family_id: family, created_at: Date.now(), updated_at: Date.now() });
const add = (t, rows) => api(`/rest/v1/${t}?on_conflict=id`, { method: 'POST', json: rows, headers: { prefer: 'resolution=ignore-duplicates,missing=default' } });
const put = (id, v, buf, type) => api(`/storage/v1/object/family/${family}/${id}/${v}`, { method: 'POST', body: buf, headers: { 'content-type': type, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' } });

/**
 * Mỗi thư mục gắn với một album và được nhớ theo mã, nên bạn đổi tên album trong ứng dụng thì
 * ảnh mới vẫn vào đúng chỗ. Album đã bị xóa trong ứng dụng thì không tự tạo lại.
 */
let kids = null;
async function albumId(key, title) {
  if (map[key]) return (await api(`/rest/v1/albums?id=eq.${map[key]}&deleted_at=is.null&select=id`))[0]?.id ?? null;
  let a = (await api(`/rest/v1/albums?title=eq.${encodeURIComponent(title)}&deleted_at=is.null&select=id&limit=1`))[0]?.id;
  if (!a) {
    kids ??= await api('/rest/v1/children?deleted_at=is.null&select=id,name,nickname');
    a = randomUUID(); const child = childFor(title, kids);
    // Con đã có album hành trình thì đưa thẳng ảnh vào đó, không tạo album thứ hai.
    const own = child ? (await api(`/rest/v1/albums?child_id=eq.${child.id}&deleted_at=is.null&select=id&order=order&limit=1`))[0]?.id : null;
    if (own) a = own;
    else { await add('albums', [{ id: a, title, tags: tagsFor(title), child_id: child?.id ?? null, order: Date.now(), status: 'published', ...base() }]); touched.add(a); await log(`Tạo album “${title}”`); }
  }
  map[key] = a; await save(MAP, map); return a;
}
/** Album do Agent tạo: chọn mẫu hợp với tên và bộ ảnh. Không đụng tới album bạn đã chỉnh. */
async function finishAlbums() {
  for (const id of touched) {
    const [a] = await api(`/rest/v1/albums?id=eq.${id}&select=title,tags,place,child_id,rev,template_id`); if (!a || a.rev > 1) continue;
    const ps = await api(`/rest/v1/album_photos?album_id=eq.${id}&select=photo_id&limit=200`), dims = ps.length ? await api(`/rest/v1/photos?id=in.(${ps.map((p) => p.photo_id).join(',')})&select=w,h`) : [];
    const [t] = suggestTemplates({ title: a.title, tags: a.tags, place: a.place ?? undefined, childId: a.child_id }, dims);
    if (t && t !== a.template_id) await api(`/rest/v1/albums?id=eq.${id}`, { method: 'PATCH', json: { template_id: t, updated_at: Date.now() } });
  }
  touched.clear();
}
function albumOf(f, rel) {
  if (f.album) return [f.path, f.album];
  const dirs = albumFolder([basename(f.path), ...rel.split('/').slice(0, -1)]);
  return [join(f.path, ...dirs.slice(1)), tidyName(dirs.at(-1))];
}
/** Tạo bản xem. HEIC và video không giải mã được ở đây thì ứng dụng web sẽ bổ sung sau. */
async function variants(buf, later) {
  const out = { w: 0, h: 0, phash: '', files: [] };
  if (later) return out;
  const { default: sharp } = await import('sharp');
  const m = await sharp(buf).metadata(), turn = (m.orientation ?? 1) >= 5;
  const data = await sharp(buf, { failOn: 'error' }).rotate().resize({ width: 3840, height: 3840, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  out.w = turn ? m.height : m.width; out.h = turn ? m.width : m.height;
  const big = Math.max(out.w, out.h);
  if (big > 1920) out.files.push(['uhd', data]);
  for (const [v, s, min, q] of [['fhd', 1920, 1280, 86], ['preview', 1280, 400, 86], ['thumb', 400, 0, 80]]) if (big > min) out.files.push([v, await sharp(data).resize({ width: s, height: s, fit: 'inside', withoutEnlargement: true }).webp({ quality: q }).toBuffer()]);
  out.phash = dHash(await sharp(data).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer());
  return out;
}
async function send(file, f) {
  const s = await stat(file), sig = `${file}|${s.size}|${Math.round(s.mtimeMs)}`;
  if (seen[sig]) return 'seen';
  if (Date.now() - Math.max(s.mtimeMs, s.ctimeMs) < 2500) return 'busy'; // file còn đang được chép
  const buf = await readFile(file), video = VID.test(file), rel = relative(f.path, file).split(sep).join('/');
  const sha = await sha256Hex(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  let id = (await api(`/rest/v1/photos?sha256=eq.${sha}&deleted_at=is.null&select=id&limit=1`))[0]?.id, res = 'dup';
  if (!id) {
    id = randomUUID(); res = 'new';
    const ex = video ? null : await readExif(buf);
    const t = resolveTaken({ exif: ex, fileName: basename(file), folderPath: join(basename(f.path), dirname(rel)).split(sep).join('/'), mtime: s.mtimeMs });
    const v = await variants(buf, video || /\.hei[cf]$/i.test(file)).catch(() => null), type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
    if (!v) { seen[sig] = 'hong'; await save(SEEN, seen); await log('Bỏ qua file hỏng', file); return 'bad'; }
    // Đưa đủ file lên trước, ghi dữ liệu sau: người thân không bao giờ thấy ảnh trống.
    await put(id, 'original', buf, type);
    for (const [k, b] of v.files) await put(id, k, b, 'image/webp');
    await add('photos', [{ id, sha256: sha, phash: v.phash, w: v.w || 4, h: v.h || 3, mime: type, kind: video ? 'video' : 'image', bytes: buf.length, taken_at: t.takenAt, taken_source: t.source, taken_guessed: t.guessed, tz_offset: t.tzOffset, variants: [...v.files.map(([k]) => k), 'original'], ...base() }]);
    await add('photo_meta', [{ id, file_name: basename(file), folder_path: dirname(rel) === '.' ? '' : dirname(rel), file_mtime: Math.round(s.mtimeMs), camera: [ex?.Make, ex?.Model].filter(Boolean).join(' ') || null, ...base() }]);
  }
  const a = await albumId(...albumOf(f, rel));
  if (a) await add('album_photos', [{ id: `${a}_${id}`, album_id: a, photo_id: id, order: Date.now(), ...base() }]);
  seen[sig] = 1; await save(SEEN, seen);
  return res;
}
async function* walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const p = join(d, e.name); if (e.isDirectory()) yield* walk(p); else if (IMG.test(e.name) || VID.test(e.name)) yield p; } }
let scanning = false;
async function scan() {
  if (scanning) return { busy: 1 };
  scanning = true; const c = { new: 0, dup: 0, busy: 0, fail: 0 };
  const fatal = (e) => e.cause || e.auth;
  try {
    if (!family) await whoami();
    for (const f of cfg.folders) try {
      for await (const p of walk(f.path)) try { const r = await send(p, f); if (r in c) c[r]++; } catch (e) { if (fatal(e)) throw e; c.fail++; await log('Lỗi', p, e.message); }
    } catch (e) { if (fatal(e)) throw e; await log('Không đọc được thư mục', f.path); }
    await finishAlbums();
    if (c.new || c.dup || c.fail) await log(`Ảnh mới ${c.new}, đã có ${c.dup}, lỗi ${c.fail}`);
  } catch (e) { await log(e.auth ? 'Phiên đăng nhập hết hạn. Hãy chạy lại: node agent.mjs login.' : 'Chưa kết nối được, sẽ thử lại sau.', e.message); c.fail++; } finally { scanning = false; }
  return c;
}
const [cmd, ...args] = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const need = () => { if (!cfg?.refresh) { console.log('Chưa đăng nhập. Chạy: node agent.mjs login'); process.exit(1); } };
switch (cmd) {
  case 'login': {
    const rl = createInterface({ input: process.stdin, output: process.stdout }), q = async (t, e, d) => process.env[e] ?? ((await rl.question(`${t}${d ? ` [${d}]` : ''}: `)) || d);
    const site = await load(new URL('./server.json', import.meta.url), {});
    const url = (site.url && !process.env.VTP_URL ? site.url : await q('Địa chỉ Supabase', 'VTP_URL', cfg?.url)).replace(/\/+$/, ''), key = site.key && !process.env.VTP_KEY ? site.key : await q('Khóa publishable hoặc anon', 'VTP_KEY', cfg?.key);
    if (/^sb_secret_/.test(key) || (key.split('.').length === 3 && Buffer.from(key.split('.')[1], 'base64url').toString().includes('service_role'))) { console.log('Đây là khóa bí mật, không dùng ở đây. Hãy lấy khóa publishable hoặc anon.'); process.exit(1); }
    cfg = { folders: [], ...cfg, url, key };
    const email = await q('Email', 'VTP_EMAIL'), password = await q('Mật khẩu (không được lưu lại)', 'VTP_PASSWORD'); rl.close();
    await auth('password', { email, password }); await whoami(); console.log(`Đã đăng nhập. Cấu hình nằm ở ${CFG}`); break;
  }
  case 'add': { need(); const p = args[0]; if (!p || !(await stat(p).catch(() => null))?.isDirectory()) { console.log('Dùng: node agent.mjs add "D:\\VTP_MEMORIES" [--album "Tên album"]'); process.exit(1); } cfg.folders = [...cfg.folders.filter((f) => f.path !== p), { path: p, album: opt('--album') }]; await save(CFG, cfg); console.log('Đã thêm thư mục', p); break; }
  case 'remove': need(); cfg.folders = cfg.folders.filter((f) => f.path !== args[0]); await save(CFG, cfg); console.log('Đã bỏ thư mục. File trong đó không bị ảnh hưởng.'); break;
  case 'once': { need(); let c = await scan(); if (c.busy) { await new Promise((r) => setTimeout(r, 3000)); c = await scan(); } process.exitCode = c.fail ? 1 : 0; break; }
  case 'run': {
    need(); await log('Bắt đầu theo dõi', cfg.folders.map((f) => f.path).join(', '));
    let t; const soon = (ms = 4000) => { clearTimeout(t); t = setTimeout(async () => { const c = await scan(); if (c.busy) soon(); }, ms); };
    for (const f of cfg.folders) try { watch(f.path, { recursive: true }, () => soon()); } catch { await log('Chỉ quét định kỳ cho', f.path); }
    setInterval(() => soon(0), 10 * 60_000); soon(0); break;
  }
  case 'status': console.log(cfg ? `Máy chủ: ${cfg.url}\nThư mục:\n${cfg.folders.map((f) => `  ${f.path}${f.album ? ` → ${f.album}` : ' (mỗi thư mục con một album)'}`).join('\n')}\nĐã xử lý: ${Object.keys(seen).length} file\nNhật ký: ${LOG}` : 'Chưa đăng nhập.'); break;
  default: console.log('VTP Sync Agent\n  login                          Đăng nhập\n  add <thư mục> [--album "Tên"]   Mặc định mỗi thư mục con là một album\n  remove <thư mục>\n  once                           Quét một lần\n  run                            Theo dõi liên tục\n  status');
}
