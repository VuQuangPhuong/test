// Ảnh của album đang chia sẻ. GET cần chữ ký có hạn do /api/share cấp; PUT chỉ dành cho chủ album.
import { get, put } from '@vercel/blob';
import { Fail, guard, idOk, json, owner, photoPath, same, sign } from './_lib.js';

export const GET = guard(async (req) => {
  const q = new URL(req.url).searchParams, id = q.get('id'), v = q.get('v'), e = Number(q.get('e'));
  const left = Math.floor((e - Date.now()) / 1000);
  if (!idOk(id) || !['t', 'v'].includes(v) || !(left > 0) || !same(q.get('s') ?? '', sign(`${id}/${v}/${e}`))) throw new Fail('gone', 'Ảnh không còn mở được.', 403);
  const r = await get(photoPath(id, v), { access: 'private' });
  if (!r || r.statusCode !== 200) throw new Fail('gone', 'Không tìm thấy ảnh.', 404);
  // Nhớ tạm đúng bằng thời gian còn lại của chữ ký: đỡ tốn hạn mức mà không kéo dài quyền xem.
  return new Response(r.stream, { headers: { 'content-type': r.blob.contentType, 'cache-control': `private, max-age=${left}`, 'vercel-cdn-cache-control': `max-age=${left}`, 'x-robots-tag': 'noindex, noimageindex', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
});

export const PUT = guard(async (req) => {
  await owner(req);
  const q = new URL(req.url).searchParams, id = q.get('id'), v = q.get('v');
  if (!idOk(id) || !['t', 'v'].includes(v)) throw new Fail('bad', 'Yêu cầu không hợp lệ.');
  const b = Buffer.from(await req.arrayBuffer());
  const type = b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : null;
  if (!type || b.length > 4_000_000) throw new Fail('type', 'Chỉ nhận ảnh dưới 4 MB.');
  await put(photoPath(id, v), b, { access: 'private', allowOverwrite: true, contentType: type });
  return json({ ok: true });
});
