// Cổng duy nhất cho khách xem bằng đường link. Mọi quyền được kiểm tra lại ở từng lần gọi,
// nên thu hồi link hoặc chuyển album về "Chỉ mình tôi" có hiệu lực ngay.
import { Fail, idOk, rest, restAll, rpc, serve, sha, sign, same, storage, str, who } from '../_shared/util.ts';

interface Link { id: string; family_id: string; label: string; album_ids: string[]; has_pin: boolean; expires_at: string | null; revoked_at: string | null; allow_download: boolean; allow_comments: boolean; allow_reactions: boolean; allow_upload: boolean }
interface AlbumRow { id: string; privacy: string }
const TTL = 1800;
const OPEN = ['link', 'link_pin', 'public'];

async function linkOf(token: unknown): Promise<Link> {
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) throw new Fail('gone', 'Đường link không đúng.', 404);
  const l = (await rest<Link[]>(`share_links?token=eq.${token}`))[0];
  if (!l || l.revoked_at) throw new Fail('gone', 'Đường link này không còn dùng được.', 404);
  if (l.expires_at && Date.parse(l.expires_at) < Date.now()) throw new Fail('expired', 'Đường link này đã hết hạn.', 410);
  return l;
}
async function allowed(l: Link): Promise<AlbumRow[]> {
  const ids = l.album_ids.filter(idOk);
  if (!ids.length) return [];
  const r = await rest<AlbumRow[]>(`albums?id=in.(${ids.join(',')})&family_id=eq.${l.family_id}&deleted_at=is.null&hidden=is.false&select=id,title,place,start_date,end_date,participants,description,intro,journal,outro,template_id,cover_photo_id,sort_mode,privacy,updated_at`);
  return r.filter((a) => OPEN.includes(a.privacy) && (a.privacy !== 'link_pin' || l.has_pin)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
async function session(l: Link, s: unknown) {
  if (!l.has_pin) return;
  const [exp, sig] = str(s, 200).split('.');
  if (!exp || !sig || Number(exp) < Date.now() || !same(sig, await sign(`${l.id}.${exp}`))) throw new Fail('pin', 'Cần nhập mã PIN.', 401);
}
async function photoAllowed(l: Link, ids: string[]): Promise<Set<string>> {
  const al = (await allowed(l)).map((a) => a.id);
  if (!al.length || !ids.length) return new Set();
  const r = await restAll<{ photo_id: string }>(`album_photos?album_id=in.(${al.join(',')})&photo_id=in.(${ids.join(',')})&deleted_at=is.null&select=photo_id&order=id`);
  return new Set(r.map((x) => x.photo_id));
}

serve(async (req, b) => {
  const l = await linkOf(b.token);
  const me = await who(req);

  if (b.action === 'open') {
    let sess: string | null = null;
    if (l.has_pin) {
      if (b.session) { try { await session(l, b.session); sess = str(b.session, 200); } catch { /* hỏi lại PIN */ } }
      if (!sess) {
        if (!b.pin) return { need: 'pin', label: l.label };
        const r = await rpc<string>('check_share_pin', { link: l.id, pin: str(b.pin, 12), who: me });
        if (r === 'locked') throw new Fail('locked', 'Nhập sai quá nhiều lần. Thử lại sau 15 phút.', 429);
        if (r !== 'ok') throw new Fail('wrong', 'Mã PIN chưa đúng.', 401);
        const exp = Date.now() + 6 * 3600e3;
        sess = `${exp}.${await sign(`${l.id}.${exp}`)}`;
      }
    }
    const albums = await allowed(l);
    const books = albums.length ? await rest<unknown[]>(`books?album_id=in.(${albums.map((a) => a.id).join(',')})&deleted_at=is.null&select=album_id,template_id,pages`) : [];
    return { label: l.label, session: sess, expiresAt: l.expires_at, albums, books, can: { download: l.allow_download, comment: l.allow_comments, react: l.allow_reactions, upload: l.allow_upload } };
  }

  await session(l, b.session);
  const albumId = b.albumId;
  const inAlbum = async () => { if (!idOk(albumId) || !(await allowed(l)).some((a) => a.id === albumId)) throw new Fail('gone', 'Album này không được chia sẻ.', 404); return albumId as string; };

  switch (b.action) {
    case 'photos': {
      const id = await inAlbum();
      const links = await restAll<{ photo_id: string; order: number }>(`album_photos?album_id=eq.${id}&deleted_at=is.null&select=photo_id,order&order=order,id`);
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < links.length; i += 150) {
        const ids = links.slice(i, i + 150).map((x) => x.photo_id).join(',');
        // Không trả về GPS, tên file, máy ảnh hay mã băm đầy đủ.
        out.push(...await rest<Record<string, unknown>[]>(`photos?id=in.(${ids})&deleted_at=is.null&select=id,w,h,kind,taken_at,taken_guessed,favorite,focal_x,focal_y,place,caption,duration_sec,variants,phash`));
      }
      const o = new Map(links.map((x) => [x.photo_id, x.order]));
      return { photos: out.map((p) => ({ ...p, order: o.get(p.id as string) })) };
    }
    case 'urls': {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 120) as { photoId?: unknown; variant?: unknown }[];
      const ok = await photoAllowed(l, items.map((x) => x.photoId).filter(idOk));
      const want = items.filter((x) => ok.has(x.photoId as string) && ['thumb', 'preview', 'fhd', 'uhd', ...(l.allow_download ? ['original'] : [])].includes(x.variant as string));
      // Bản gốc chỉ dành cho video khi cho phép tải; ảnh gốc luôn bị chặn vì còn metadata.
      const orig = want.filter((x) => x.variant === 'original').map((x) => x.photoId as string);
      const vids = orig.length ? new Set((await rest<{ id: string }[]>(`photos?id=in.(${orig.join(',')})&kind=eq.video&select=id`)).map((v) => v.id)) : new Set<string>();
      const paths = want.filter((x) => x.variant !== 'original' || vids.has(x.photoId as string)).map((x) => `${l.family_id}/${x.photoId}/${x.variant}`);
      if (!paths.length) return { urls: {} };
      const r = await storage('object/sign/family', { expiresIn: TTL, paths });
      const j = await r.json() as { path: string; signedURL: string | null }[];
      return { ttl: TTL, urls: Object.fromEntries((Array.isArray(j) ? j : []).filter((x) => x.signedURL).map((x) => [x.path.slice(l.family_id.length + 1), `/storage/v1${x.signedURL}`])) };
    }
    case 'react': {
      if (!l.allow_reactions) throw new Fail('off', 'Chức năng thả tim đang tắt.', 403);
      if (!idOk(b.photoId) || !(await photoAllowed(l, [b.photoId])).has(b.photoId)) throw new Fail('gone', 'Không tìm thấy ảnh.', 404);
      if (!(await rpc<boolean>('rate_ok', { k: 'react:' + me, max_hits: 120, seconds: 600 }))) throw new Fail('slow', 'Thao tác quá nhanh.', 429);
      const visitor = (await sha(l.id + str(b.visitor, 64))).slice(0, 32);
      if (b.on) await rest('reactions?on_conflict=photo_id,visitor', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: JSON.stringify({ family_id: l.family_id, photo_id: b.photoId, visitor }) });
      else await rest(`reactions?photo_id=eq.${b.photoId}&visitor=eq.${visitor}`, { method: 'DELETE' });
      return { ok: true };
    }
    case 'social': {
      const id = await inAlbum();
      const links = await restAll<{ photo_id: string }>(`album_photos?album_id=eq.${id}&deleted_at=is.null&select=photo_id&order=id`);
      const hearts: Record<string, number> = {};
      for (let i = 0; i < links.length; i += 150) for (const r of await rest<{ photo_id: string }[]>(`reactions?photo_id=in.(${links.slice(i, i + 150).map((x) => x.photo_id).join(',')})&select=photo_id`)) hearts[r.photo_id] = (hearts[r.photo_id] ?? 0) + 1;
      const comments = l.allow_comments ? await rest<unknown[]>(`comments?album_id=eq.${id}&select=id,photo_id,author,body,created_at&order=created_at.desc&limit=200`) : [];
      return { hearts, comments };
    }
    case 'comment': {
      if (!l.allow_comments) throw new Fail('off', 'Chức năng bình luận đang tắt.', 403);
      const id = await inAlbum();
      const author = str(b.author, 60).trim(), body = str(b.body, 1000).trim();
      if (!author || !body) throw new Fail('empty', 'Hãy nhập tên và lời nhắn.');
      if (!(await rpc<boolean>('rate_ok', { k: 'comment:' + me, max_hits: 10, seconds: 600 }))) throw new Fail('slow', 'Bạn gửi hơi nhanh, đợi vài phút nhé.', 429);
      const photo = idOk(b.photoId) && (await photoAllowed(l, [b.photoId])).has(b.photoId) ? b.photoId : null;
      await rest('comments', { method: 'POST', body: JSON.stringify({ family_id: l.family_id, album_id: id, photo_id: photo, link_id: l.id, author, body }) });
      return { ok: true };
    }
    case 'upload': {
      if (!l.allow_upload) throw new Fail('off', 'Đường link này không nhận thêm ảnh.', 403);
      const id = await inAlbum();
      const name = str(b.name, 120).replace(/[^\p{L}\p{N}._ -]/gu, '_');
      if (!/\.(jpe?g|png|webp|heic|heif|gif|mp4|mov)$/i.test(name)) throw new Fail('type', 'Chỉ nhận ảnh hoặc video.');
      if (!(await rpc<boolean>('rate_ok', { k: 'up:' + me, max_hits: 200, seconds: 3600 }))) throw new Fail('slow', 'Đã gửi quá nhiều ảnh, thử lại sau một giờ.', 429);
      const path = `${l.family_id}/inbox/${crypto.randomUUID()}.${name.split('.').pop()!.toLowerCase()}`;
      const r = await storage(`object/upload/sign/family/${path}`, {});
      if (!r.ok) throw new Fail('server', 'Không mở được chỗ nhận ảnh.', 500);
      const j = await r.json() as { url: string };
      await rest('contributions', { method: 'POST', body: JSON.stringify({ family_id: l.family_id, link_id: l.id, album_id: id, path, file_name: name, author: str(b.author, 60) }) });
      return { url: `/storage/v1${j.url}` };
    }
  }
  throw new Fail('action', 'Yêu cầu không hợp lệ.');
});
