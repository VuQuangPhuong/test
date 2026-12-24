// Kiểm thử phân quyền trên Supabase chạy thật (npx supabase start). Không giả lập.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SB_URL ?? 'http://127.0.0.1:54321', ANON = process.env.SB_ANON, SERVICE = process.env.SB_SERVICE;
if (!ANON || !SERVICE) throw new Error('Cần SB_ANON và SB_SERVICE – chạy qua supabase/tests/run.sh');
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const now = () => ({ created_at: Date.now(), updated_at: Date.now() });
async function user(name) {
  const email = `${name}-${run}@vtp.test`, password = 'Mat-khau-' + run;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(error);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  assert.ifError((await c.auth.signInWithPassword({ email, password })).error);
  return Object.assign(c, { email, uid: data.user.id });
}
const call = async (fn, body, token = ANON, ip) => { const r = await fetch(`${URL_}/functions/v1/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: ANON, authorization: `Bearer ${token}`, ...(ip ? { 'x-forwarded-for': ip } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const ph = (id, x = {}) => ({ id, sha256: id, phash: '', w: 100, h: 80, mime: 'image/jpeg', kind: 'image', bytes: 10, variants: ['thumb', 'original'], ...now(), ...x });
const P = (s) => `${s}-${run}`;
let owner, editor, family, stranger, anon, fam;

before(async () => {
  await admin.from('families').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  [owner, editor, family, stranger] = await Promise.all(['ba', 'me', 'ong', 'la'].map(user));
  anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const r = await owner.rpc('create_family', { family_name: 'Thử', my_name: 'Ba' });
  assert.ifError(r.error); fam = r.data;
  assert.ifError((await owner.from('invites').insert([{ family_id: fam, email: editor.email, role: 'editor' }, { family_id: fam, email: family.email, role: 'family' }])).error);
  assert.equal((await editor.rpc('accept_invite', { my_name: 'Mẹ' })).data, 'editor');
  assert.equal((await family.rpc('accept_invite', { my_name: 'Ông' })).data, 'family');
  assert.ifError((await owner.from('photos').insert([ph(P('p-secret')), ph(P('p-fam')), ph(P('p-link'))], { defaultToNull: false })).error);
  assert.ifError((await owner.from('photo_meta').insert([{ id: P('p-link'), lat: 11.94, lng: 108.44, file_name: 'IMG.jpg', ...now() }])).error);
  assert.ifError((await owner.from('albums').insert([{ id: P('a-secret'), title: 'Riêng', status: 'published', ...now() }, { id: P('a-fam'), title: 'Nhà', privacy: 'family', status: 'published', ...now() }, { id: P('a-draft'), title: 'Nháp', privacy: 'family', ...now() }, { id: P('a-link'), title: 'Link', privacy: 'link', status: 'published', ...now() }, { id: P('a-pin'), title: 'Pin', privacy: 'link_pin', status: 'published', ...now() }], { defaultToNull: false })).error);
  const ap = (a, p) => ({ id: `${P(a)}_${P(p)}`, album_id: P(a), photo_id: P(p), order: 1, ...now() });
  assert.ifError((await owner.from('album_photos').insert([ap('a-secret', 'p-secret'), ap('a-fam', 'p-fam'), ap('a-link', 'p-link'), ap('a-pin', 'p-link')])).error);
  for (const p of ['p-secret', 'p-fam', 'p-link']) for (const v of ['thumb', 'original']) assert.ifError((await owner.storage.from('family').upload(`${fam}/${P(p)}/${v}`, new Blob([p + v], { type: 'image/jpeg' }))).error);
});
const ids = async (c, t) => ((await c.from(t).select('id')).data ?? []).map((x) => x.id).sort();

test('người lạ và khách chưa đăng nhập không thấy gì', async () => {
  for (const c of [stranger, anon]) for (const t of ['albums', 'photos', 'photo_meta', 'letters', 'children', 'members', 'share_links', 'share_secrets', 'pin_attempts', 'tv_sessions']) assert.equal(((await c.from(t).select('*')).data ?? []).length, 0, t);
  assert.ok((await stranger.rpc('create_family', { family_name: 'x', my_name: 'x' })).error, 'không tạo được gia đình thứ hai');
  assert.ok((await stranger.from('albums').insert({ id: P('hack'), title: 'x', family_id: fam, ...now() })).error);
  assert.ok((await stranger.from('members').insert({ family_id: fam, user_id: stranger.uid, role: 'owner' })).error);
  assert.equal((await stranger.rpc('accept_invite', { my_name: '' })).data, null);
});
test('album mới mặc định riêng tư', async () => assert.equal((await owner.from('albums').select('privacy').eq('id', P('a-secret')).single()).data.privacy, 'private'));
test('thành viên gia đình chỉ thấy album được mở và đã xuất bản', async () => {
  assert.deepEqual(await ids(family, 'albums'), [P('a-fam'), P('a-link'), P('a-pin')].sort());
  assert.deepEqual(await ids(family, 'photos'), [P('p-fam'), P('p-link')].sort());
  assert.equal((await ids(family, 'photo_meta')).length, 0, 'không thấy GPS');
});
test('thành viên gia đình không sửa, không xóa được', async () => {
  await family.from('albums').update({ title: 'Đã phá' }).eq('id', P('a-fam'));
  await family.from('photos').delete().eq('id', P('p-fam'));
  assert.equal((await owner.from('albums').select('title').eq('id', P('a-fam')).single()).data.title, 'Nhà');
  assert.equal((await ids(owner, 'photos')).length, 3);
  assert.ok((await family.from('photos').insert(ph(P('p-x')))).error);
  await family.from('members').update({ role: 'owner' }).eq('user_id', family.uid);
  assert.equal((await owner.from('members').select('role').eq('user_id', family.uid).single()).data.role, 'family');
});
test('người cập nhật không mở được album riêng tư của chủ', async () => {
  assert.ok(!(await ids(editor, 'albums')).includes(P('a-secret')));
  assert.ok(!(await ids(editor, 'photos')).includes(P('p-secret')));
  assert.ok((await editor.from('album_photos').insert({ id: P('steal'), album_id: P('a-fam'), photo_id: P('p-secret'), order: 1, ...now() })).error, 'gắn ảnh riêng tư vào album khác phải bị chặn');
  assert.ok((await editor.from('album_photos').update({ photo_id: P('p-secret') }).eq('id', `${P('a-fam')}_${P('p-fam')}`).select()).error);
  assert.ok((await editor.from('albums').update({ privacy: 'public' }).eq('id', P('a-fam')).select()).error, 'không tự nới quyền riêng tư');
  assert.ifError((await editor.from('albums').update({ intro: 'Mẹ viết' }).eq('id', P('a-fam'))).error);
  assert.equal((await owner.from('albums').select('intro,rev').eq('id', P('a-fam')).single()).data.intro, 'Mẹ viết');
  await editor.from('photos').delete().eq('id', P('p-fam'));
  assert.equal((await ids(owner, 'photos')).length, 3, 'chỉ chủ được xóa hẳn');
});
test('kho ảnh: ký URL theo đúng quyền, bản gốc chỉ cho người cập nhật', async () => {
  const get = async (c, p, v) => !!(await c.storage.from('family').createSignedUrl(`${fam}/${P(p)}/${v}`, 60)).data?.signedUrl;
  assert.deepEqual([await get(family, 'p-fam', 'thumb'), await get(family, 'p-fam', 'original'), await get(family, 'p-secret', 'thumb'), await get(editor, 'p-fam', 'original'), await get(editor, 'p-secret', 'thumb'), await get(owner, 'p-secret', 'original'), await get(anon, 'p-link', 'thumb'), await get(stranger, 'p-link', 'thumb')], [true, false, false, true, false, true, false, false]);
  assert.equal((await fetch(`${URL_}/storage/v1/object/public/family/${fam}/${P('p-link')}/thumb`)).ok, false, 'không có đường dẫn công khai');
  assert.ok((await family.storage.from('family').upload(`${fam}/x/thumb`, new Blob(['x']))).error);
  assert.equal(((await editor.storage.from('family').remove([`${fam}/${P('p-fam')}/thumb`])).data ?? []).length, 0);
});
test('thư chưa tới ngày mở không rời máy chủ', async () => {
  await owner.from('letters').insert([{ id: P('l-old'), title: 'Đã mở', body: 'a', open_at: '2020-01-01', ...now() }, { id: P('l-new'), title: 'Mai sau', body: 'bí mật', open_at: '2090-01-01', ...now() }, { id: P('l-draft'), title: 'Nháp', body: 'b', ...now() }], { defaultToNull: false });
  assert.deepEqual(await ids(family, 'letters'), [P('l-old')]);
});
test('đường link: xem được đúng album, không lộ GPS, không lộ album khác', async () => {
  const { data: l } = await owner.from('share_links').insert({ family_id: fam, album_ids: [P('a-link'), P('a-secret'), P('a-pin')], allow_comments: true }).select().single();
  const o = await call('share', { action: 'open', token: l.token });
  assert.deepEqual(o.albums.map((a) => a.id), [P('a-link')], 'album riêng tư và album cần PIN bị loại dù nằm trong link');
  const r = await call('share', { action: 'photos', token: l.token, albumId: P('a-link') });
  assert.equal(r.photos.length, 1); assert.ok(!JSON.stringify(r).match(/lat|lng|file_name|sha256|IMG/));
  assert.equal((await call('share', { action: 'photos', token: l.token, albumId: P('a-secret') })).status, 404);
  const u = await call('share', { action: 'urls', token: l.token, items: [{ photoId: P('p-link'), variant: 'thumb' }, { photoId: P('p-link'), variant: 'original' }, { photoId: P('p-secret'), variant: 'thumb' }, { photoId: P('p-fam'), variant: 'thumb' }] });
  assert.deepEqual(Object.keys(u.urls), [`${P('p-link')}/thumb`]);
  assert.equal((await fetch(URL_ + Object.values(u.urls)[0])).status, 200, 'URL ký dùng được');
  assert.equal((await call('share', { action: 'upload', token: l.token, albumId: P('a-link'), name: 'a.jpg' })).status, 403);
  assert.equal((await call('share', { action: 'comment', token: l.token, albumId: P('a-link'), author: 'Bà', body: 'Xinh quá' })).status, 200);
  assert.equal((await call('share', { action: 'react', token: l.token, photoId: P('p-link'), visitor: 'khach-12345', on: true })).status, 200);
  assert.equal((await call('share', { action: 'react', token: l.token, photoId: P('p-secret'), visitor: 'khach-12345', on: true })).status, 404);
  const s = await call('share', { action: 'social', token: l.token, albumId: P('a-link') });
  assert.equal(s.hearts[P('p-link')], 1); assert.equal(s.comments.length, 1);
  // Chuyển album về riêng tư → khách mất quyền ngay
  await owner.from('albums').update({ privacy: 'private' }).eq('id', P('a-link'));
  assert.equal((await call('share', { action: 'photos', token: l.token, albumId: P('a-link') })).status, 404);
  await owner.from('albums').update({ privacy: 'link' }).eq('id', P('a-link'));
  await owner.from('share_links').update({ revoked_at: new Date().toISOString() }).eq('id', l.id);
  assert.equal((await call('share', { action: 'open', token: l.token })).status, 404, 'thu hồi có hiệu lực ngay');
  const { data: e } = await owner.from('share_links').insert({ family_id: fam, album_ids: [P('a-link')], expires_at: '2020-01-01' }).select().single();
  assert.equal((await call('share', { action: 'open', token: e.token })).status, 410);
});
test('mã PIN kiểm tra ở máy chủ, khóa sau 5 lần sai', async () => {
  const { data: l } = await owner.from('share_links').insert({ family_id: fam, album_ids: [P('a-pin')] }).select().single();
  assert.ifError((await owner.rpc('set_share_pin', { link: l.id, pin: '246810' })).error);
  assert.ok((await editor.rpc('set_share_pin', { link: l.id, pin: '1111' })).error);
  assert.equal(((await owner.from('share_secrets').select('*')).data ?? []).length, 0, 'mã băm cũng không đọc được');
  assert.ok((await owner.rpc('check_share_pin', { link: l.id, pin: '1', who: 'x' })).error, 'hàm nội bộ không gọi được từ trình duyệt');
  assert.equal((await call('share', { action: 'open', token: l.token })).need, 'pin');
  assert.equal((await call('share', { action: 'photos', token: l.token, albumId: P('a-pin') })).status, 401);
  assert.equal((await call('share', { action: 'photos', token: l.token, albumId: P('a-pin'), session: '9999999999999.abcd' })).status, 401);
  const ok = await call('share', { action: 'open', token: l.token, pin: '246810' });
  assert.equal(ok.albums.length, 1);
  assert.equal((await call('share', { action: 'photos', token: l.token, albumId: P('a-pin'), session: ok.session })).photos.length, 1);
  const st = [];
  for (let i = 0; i < 6; i++) st.push((await call('share', { action: 'open', token: l.token, pin: '0000' })).status);
  assert.deepEqual(st, [401, 401, 401, 401, 401, 429]);
  assert.equal((await call('share', { action: 'open', token: l.token, pin: '246810' })).status, 429, 'đang khóa thì mã đúng cũng phải đợi');
});
test('người thân góp ảnh qua link: vào hộp chờ duyệt, không tự hiện', async () => {
  const { data: l } = await owner.from('share_links').insert({ family_id: fam, album_ids: [P('a-link')], allow_upload: true }).select().single();
  const u = await call('share', { action: 'upload', token: l.token, albumId: P('a-link'), name: 'bà chụp.jpg', author: 'Bà' });
  assert.equal(u.status, 200, u.message);
  assert.equal((await fetch(URL_ + u.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: 'anh' })).status, 200);
  assert.equal((await call('share', { action: 'upload', token: l.token, albumId: P('a-link'), name: 'virus.exe' })).status, 400);
  const c = (await owner.from('contributions').select('*')).data;
  assert.equal(c.length, 1); assert.equal(c[0].status, 'pending');
  assert.equal(((await editor.from('contributions').select('*')).data ?? []).length, 0);
  assert.equal((await owner.storage.from('family').download(c[0].path)).data.size, 3);
});
test('ghép TV bằng mã 6 số, chỉ chủ sở hữu ghép được', async () => {
  const tv = await call('tv', { action: 'create' });
  assert.match(tv.code, /^\d{6}$/);
  assert.equal((await call('tv', { action: 'status', id: tv.id, secret: 'sai' })).status, 404);
  const tok = async (c) => (await c.auth.getSession()).data.session.access_token;
  assert.equal((await call('tv', { action: 'claim', code: tv.code, albumIds: [P('a-link')] })).status, 401);
  assert.equal((await call('tv', { action: 'claim', code: tv.code, albumIds: [P('a-link')] }, await tok(family))).status, 403);
  assert.equal((await call('tv', { action: 'claim', code: tv.code, albumIds: [P('a-link')] }, await tok(owner))).channel, tv.channel);
  const st = await call('tv', { action: 'status', id: tv.id, secret: tv.secret });
  assert.ok(st.paired); assert.equal((await call('share', { action: 'open', token: st.token })).albums.length, 1);
  assert.equal((await call('tv', { action: 'claim', code: tv.code, albumIds: [P('a-link')] }, await tok(owner))).status, 404, 'mã dùng một lần');
});
test('AI: cần đăng nhập, chưa có khóa thì báo rõ', async (ctx) => {
  const t = (await owner.auth.getSession()).data.session.access_token;
  const bad = await call('ai-write', { action: 'status' }, 'x').catch(() => ({ status: 503 }));
  if (bad.status === 503 && !bad.error) return ctx.skip('Edge Runtime không tải được gói npm (mạng bị chặn)');
  assert.equal(bad.status, 401);
  const r = await call('ai-write', { action: 'status' }, t);
  assert.equal(r.status, 200, r.message); assert.equal(r.ready, false);
});
test('rev/seq tăng để đồng bộ, không giả mạo được chủ sở hữu dòng', async () => {
  const a = (await owner.from('albums').select('rev,seq').eq('id', P('a-fam')).single()).data;
  await owner.from('albums').update({ title: 'Nhà 2', rev: 999, family_id: '00000000-0000-0000-0000-000000000001' }).eq('id', P('a-fam'));
  const b = (await owner.from('albums').select('rev,seq,family_id').eq('id', P('a-fam')).single()).data;
  assert.equal(b.rev, a.rev + 1); assert.ok(b.seq > a.seq); assert.equal(b.family_id, fam);
});
