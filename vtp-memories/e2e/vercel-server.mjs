// Chỉ dùng để kiểm thử: chạy đúng các file api/ và thư viện @vercel/blob thật, kho Blob được giả lập trong bộ nhớ.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const PORT = Number(process.env.PORT ?? 4174), root = process.env.DIST ?? 'dist-vercel', store = new Map(), ops = { simple: 0, advanced: 0 };
Object.assign(process.env, { VERCEL_BLOB_API_URL: `http://127.0.0.1:${PORT}/__blob`, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_teststore_abcdef', VTP_PASSWORD: 'mat-khau-thu-nghiem', VERCEL_BLOB_RETRIES: '0' });
const real = globalThis.fetch;
globalThis.fetch = async (u, o) => { // SDK đọc file riêng tư thẳng từ tên miền của kho
  const x = new URL(typeof u === 'string' || u instanceof URL ? u : u.url); if (!/\.private\.blob\.vercel-storage\.com$/i.test(x.hostname)) return real(u, o);
  ops.simple++; if (new Headers(o?.headers).get('authorization') !== `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`) return new Response('no', { status: 403 });
  const b = store.get(decodeURIComponent(x.pathname.slice(1))); return b ? new Response(b.body, { headers: { 'content-type': b.type, etag: b.etag, 'content-length': String(b.body.length), 'last-modified': b.at.toUTCString() } }) : new Response('', { status: 404 });
};
const share = await import('../api/share.js'), photo = await import('../api/photo.js');
const info = (k, b) => ({ url: `https://teststore.private.blob.vercel-storage.com/${k}`, downloadUrl: '', pathname: k, size: b.body.length, uploadedAt: b.at.toISOString(), etag: b.etag, contentType: b.type, contentDisposition: '' });
function blob(req, u, body) {
  const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } }), k = u.searchParams.get('pathname');
  if (req.method === 'PUT') { ops.advanced++; if (req.headers['x-vercel-blob-access'] !== 'private') return J({ error: { code: 'bad_request', message: 'not private' } }, 400); const old = store.get(k), im = req.headers['x-if-match']; if (im && im !== old?.etag) return J({ error: { code: 'precondition_failed', message: 'etag' } }, 412); const b = { body, type: req.headers['x-content-type'], at: new Date(), etag: `"${createHash('md5').update(body).digest('hex')}"` }; store.set(k, b); return J(info(k, b)); }
  if (req.method === 'POST') { for (const x of JSON.parse(body).urls) store.delete(x.replace(/^https:\/\/[^/]+\//, '')); return J(null); }
  ops.advanced++; const p = u.searchParams.get('prefix') ?? ''; return J({ hasMore: false, blobs: [...store].filter(([x]) => x.startsWith(p)).map(([x, b]) => info(x, b)) });
}
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
createServer(async (q, s) => {
  const u = new URL(q.url, `http://127.0.0.1:${PORT}`), chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks); let r;
  try {
    if (u.pathname.startsWith('/__blob')) r = blob(q, u, body);
    else if (u.pathname === '/__state') r = new Response(JSON.stringify({ ops, files: [...store].map(([k, b]) => ({ k, type: b.type, exif: /Exif|GPS/.test(b.body.toString('latin1')) })), json: [...store].filter(([k]) => k.endsWith('.json')).map(([k, b]) => ({ k, t: b.body.toString() })) }));
    else if (u.pathname.startsWith('/api/')) { const h = { '/api/share': share, '/api/photo': photo }[u.pathname]?.[q.method]; r = h ? await h(new Request(u, { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : body })) : new Response('', { status: 405 }); }
    else { const f = join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)); r = await readFile(f).then((b) => new Response(b, { headers: { 'content-type': T[extname(f)] ?? 'application/octet-stream' } }), () => new Response('', { status: 404 })); }
  } catch (e) { console.error(e); r = new Response(String(e), { status: 500 }); }
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, '127.0.0.1');
