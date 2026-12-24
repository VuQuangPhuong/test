// Ghép TV với điện thoại bằng mã 6 số, hiệu lực 10 phút, dùng một lần.
import { Fail, idOk, rest, rpc, serve, sha, str, userOf, who } from '../_shared/util.ts';

interface Tv { id: string; code: string; secret_hash: string; channel: string; link_id: string | null; expires_at: string }
serve(async (req, b) => {
  if (b.action === 'create') {
    if (!(await rpc<boolean>('rate_ok', { k: 'tv:' + (await who(req)), max_hits: 20, seconds: 600 }))) throw new Fail('slow', 'Thử lại sau vài phút.', 429);
    await rest(`tv_sessions?expires_at=lt.${new Date(Date.now() - 864e5).toISOString()}`, { method: 'DELETE' });
    const secret = crypto.randomUUID() + crypto.randomUUID();
    for (let i = 0; i < 6; i++) {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000).padStart(6, '0');
      if ((await rest<Tv[]>(`tv_sessions?code=eq.${code}&expires_at=gt.${new Date().toISOString()}`)).length) continue;
      const [t] = await rest<Tv[]>('tv_sessions', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ code, secret_hash: await sha(secret) }) });
      return { id: t!.id, code, secret, channel: t!.channel, expiresAt: t!.expires_at };
    }
    throw new Fail('server', 'Chưa tạo được mã, thử lại.', 500);
  }
  if (b.action === 'status') {
    if (!idOk(b.id)) throw new Fail('gone', 'Phiên không tồn tại.', 404);
    const t = (await rest<Tv[]>(`tv_sessions?id=eq.${b.id}`))[0];
    if (!t || t.secret_hash !== (await sha(str(b.secret, 100)))) throw new Fail('gone', 'Phiên không tồn tại.', 404);
    if (!t.link_id) return { paired: false, expired: Date.parse(t.expires_at) < Date.now() };
    const l = (await rest<{ token: string }[]>(`share_links?id=eq.${t.link_id}&select=token`))[0];
    return { paired: !!l, token: l?.token };
  }
  if (b.action === 'claim') {
    const u = await userOf(req);
    if (u.role !== 'owner') throw new Fail('auth', 'Chỉ chủ sở hữu ghép được TV.', 403);
    if (!(await rpc<boolean>('rate_ok', { k: 'claim:' + u.id, max_hits: 10, seconds: 600 }))) throw new Fail('slow', 'Thử lại sau vài phút.', 429);
    const code = str(b.code, 6);
    const ids = (Array.isArray(b.albumIds) ? b.albumIds : []).filter(idOk).slice(0, 200);
    if (!/^\d{6}$/.test(code) || !ids.length) throw new Fail('code', 'Nhập đủ 6 số và chọn ít nhất một album.');
    const t = (await rest<Tv[]>(`tv_sessions?code=eq.${code}&link_id=is.null&expires_at=gt.${new Date().toISOString()}`))[0];
    if (!t) throw new Fail('code', 'Mã không đúng hoặc đã hết hạn.', 404);
    const [l] = await rest<{ id: string }[]>('share_links', { method: 'POST', prefer: 'return=representation', body: JSON.stringify({ family_id: u.family, label: 'TV gia đình', album_ids: ids, expires_at: new Date(Date.now() + 864e5).toISOString(), allow_reactions: false }) });
    await rest(`tv_sessions?id=eq.${t.id}`, { method: 'PATCH', body: JSON.stringify({ link_id: l!.id }) });
    return { channel: t.channel, linkId: l!.id };
  }
  throw new Fail('action', 'Yêu cầu không hợp lệ.');
});
