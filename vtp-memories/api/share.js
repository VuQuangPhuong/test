// Cổng chia sẻ album: chủ album đăng, cập nhật, thu hồi; khách mở bằng đường link.
import { del, list } from '@vercel/blob';
import { Fail, guard, idOk, json, limit, linkPath, newId, owner, pinHash, pinOk, readJson, same, setup, sign, writeJson } from './_lib.js';

const INDEX = 'index.json', HALF = 30 * 60e3;
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
const dead = (l) => !!l.revoked_at || (!!l.expires_at && Date.parse(l.expires_at) < Date.now());
/** Sửa sổ đường link; hai máy cùng sửa thì máy sau đọc lại rồi làm lại. */
async function edit(f) {
  for (let i = 0; ; i++) {
    const cur = await readJson(INDEX), d = cur?.data ?? { links: [] }, out = await f(d);
    // Sau vài lần vẫn vướng thì ghi thẳng: gia đình chỉ có một người đăng, không đáng để việc đăng bị kẹt.
    try { await writeJson(INDEX, d, cur && i < 3 ? { ifMatch: cur.etag } : {}); return { d, out }; } catch (e) { if (i >= 3 || e?.constructor?.name !== 'BlobPreconditionFailedError') throw e; }
  }
}
/** Xóa ảnh không còn đường link nào dùng. Bỏ qua ảnh vừa tải lên trong một giờ vì có thể đang đăng dở. */
async function sweep(d) {
  const keep = new Set(d.links.filter((l) => !dead(l)).flatMap((l) => Object.keys(l.photos))), live = new Set(d.links.filter((l) => !dead(l)).map((l) => linkPath(l.token))), gone = [];
  for (const prefix of ['p/', 'l/']) for (let cursor; ;) {
    const r = await list({ prefix, cursor, limit: 1000 });
    for (const b of r.blobs) if (prefix === 'l/' ? !live.has(b.pathname) : !keep.has(b.pathname.split('/')[1])) if (prefix === 'l/' || Date.now() - new Date(b.uploadedAt).getTime() > 3600e3 || d.dropped?.includes(b.pathname.split('/')[1])) gone.push(b.pathname);
    if (!r.hasMore) break; cursor = r.cursor;
  }
  for (let i = 0; i < gone.length; i += 100) await del(gone.slice(i, i + 100));
}
const row = ({ pin, ...l }) => ({ ...l, has_pin: !!pin });

async function asOwner(b) {
  switch (b.action) {
    case 'links': return { links: ((await readJson(INDEX))?.data.links ?? []).map(row) };
    case 'publish': {
      const s = b.snapshot;
      if (!s || !Array.isArray(s.albums) || !Array.isArray(s.books) || typeof s.photos !== 'object') throw new Fail('bad', 'Dữ liệu album không hợp lệ.');
      const photos = Object.fromEntries(Object.entries(b.sizes ?? {}).filter(([k]) => idOk(k)).map(([k, v]) => [k, Number(v) || 0]));
      if (b.pin && !/^\d{6,8}$/.test(b.pin)) throw new Fail('pin', 'Mã PIN gồm 6 đến 8 chữ số.');
      let lost = false;
      const { d, out } = await edit((d) => {
        let l = b.id ? d.links.find((x) => x.id === b.id) : null;
        if (b.id && (!l || dead(l))) throw new Fail('gone', 'Đường link này đã thu hồi hoặc hết hạn.', 404);
        if (!l) { l = { id: newId(8), token: newId(24), created_at: new Date().toISOString(), revoked_at: null, expires_at: b.expiresAt && !Number.isNaN(Date.parse(b.expiresAt)) ? new Date(b.expiresAt).toISOString() : null, label: str(b.label, 80), pin: b.pin ? pinHash(b.pin) : null, allow_download: !!b.download, allow_comments: false, allow_reactions: false, allow_upload: false, auto: !!b.auto, all: !!b.all, photos: {} }; d.links.unshift(l); }
        d.dropped = Object.keys(l.photos).filter((x) => !(x in photos));
        for (const x of d.links) if (dead(x) && Object.keys(x.photos).length) { d.dropped.push(...Object.keys(x.photos)); x.photos = {}; }
        lost = d.dropped.length > 0;
        Object.assign(l, { photos, album_ids: s.albums.map((a) => a.id).filter(idOk), titles: s.albums.map((a) => str(a.title, 200)), hash: str(b.hash, 80), updated_at: new Date().toISOString() });
        return l;
      });
      try { await writeJson(linkPath(out.token), { ...row(out), token: undefined, label: undefined, hash: undefined, photos: undefined, titles: undefined, pin: out.pin, snapshot: s }); }
      catch (e) { await edit((d) => { const l = d.links.find((x) => x.id === out.id); if (l) l.hash = ''; }).catch(() => {}); throw e; }
      if (lost) await sweep(d);
      return { link: row(out) };
    }
    case 'revoke': {
      const { d } = await edit((d) => { const l = d.links.find((x) => x.id === b.id); if (!l) throw new Fail('gone', 'Không tìm thấy đường link.', 404); l.revoked_at = new Date().toISOString(); d.dropped = Object.keys(l.photos); l.photos = {}; return l; });
      const l = d.links.find((x) => x.id === b.id);
      await del(linkPath(l.token)); seen.delete(l.token); await sweep(d);
      return { ok: true };
    }
  }
  return null;
}

/* ---------- Khách xem ---------- */
const seen = new Map();
async function linkOf(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) throw new Fail('gone', 'Đường link không đúng.', 404);
  let h = seen.get(token);
  if (!h || h.t < Date.now()) { if (seen.size > 50) seen.clear(); h = { l: (await readJson(linkPath(token)))?.data ?? null, t: Date.now() + 20_000 }; seen.set(token, h); }
  if (!h.l) throw new Fail('gone', 'Đường link này không còn dùng được.', 404);
  if (dead(h.l)) throw new Fail('expired', 'Đường link này đã hết hạn.', 410);
  return h.l;
}
const session = (l, s) => { const [e, g] = str(s, 200).split('.'); return !!g && Number(e) > Date.now() && same(g, sign(`s/${l.id}/${l.pin}/${e}`)); };
async function asGuest(b) {
  const l = await linkOf(b.token);
  if (b.action === 'open') {
    let s = null;
    if (l.pin) {
      if (session(l, b.session)) s = b.session;
      else {
        if (!b.pin) return { need: 'pin', label: '' };
        const t = limit('pin:' + l.id, 8, 15 * 60e3);
        if (!pinOk(str(b.pin, 12), l.pin)) { t.bad(); await new Promise((r) => setTimeout(r, 600)); throw new Fail('wrong', 'Mã PIN chưa đúng.', 401); }
        t.good(); const e = Date.now() + 6 * 3600e3; s = `${e}.${sign(`s/${l.id}/${l.pin}/${e}`)}`;
      }
    }
    return { label: '', session: s, albums: l.snapshot.albums, books: l.snapshot.books, can: { download: l.allow_download, comment: false, react: false, upload: false } };
  }
  if (l.pin && !session(l, b.session)) throw new Fail('pin', 'Cần nhập mã PIN.', 401);
  if (b.action === 'photos') { const p = idOk(b.albumId) && Object.hasOwn(l.snapshot.photos, b.albumId) ? l.snapshot.photos[b.albumId] : null; if (!p) throw new Fail('gone', 'Album này không được chia sẻ.', 404); return { photos: p }; }
  if (b.action === 'urls') {
    const ok = new Set(Object.values(l.snapshot.photos).flat().map((p) => p.id)), e = (Math.floor(Date.now() / HALF) + 2) * HALF, urls = {};
    for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 160)) {
      const v = x?.variant === 'thumb' ? 't' : ['preview', 'fhd', 'uhd'].includes(x?.variant) ? 'v' : null;
      if (v && ok.has(x.photoId)) urls[`${x.photoId}/${x.variant}`] = `/api/photo?id=${x.photoId}&v=${v}&e=${e}&s=${sign(`${x.photoId}/${v}/${e}`)}`;
    }
    return { ttl: Math.floor((e - Date.now()) / 1000), urls };
  }
  throw new Fail('action', 'Yêu cầu không hợp lệ.');
}

export const GET = guard(async () => json({ vtp: 1, ...setup() }));
export const POST = guard(async (req) => {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') throw new Fail('bad', 'Yêu cầu không hợp lệ.');
  if (['links', 'publish', 'revoke'].includes(b.action)) { await owner(req); return json(await asOwner(b)); }
  const s = setup(); if (!s.blob || !s.password) throw new Fail('setup', 'Trang chia sẻ chưa được cài đặt xong.', 503);
  return json(await asGuest(b));
});
