// Quét thư mục ảnh trước khi nhập: CHỈ ĐỌC, không sửa, đổi tên, di chuyển hay xóa file gốc.
// Dùng: npm run scan -- "D:\VTP_MEMORIES"   → tạo vtp-scan-report.html và vtp-scan-report.json trong thư mục hiện tại.
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clusterEvents, dHash, readExif, resolveTaken, sha256Hex, similarGroups, SOURCE_LABEL, suggestCover, writeFromTemplate } from './sync-agent/core.mjs';

const root = resolve(process.argv[2] ?? 'VTP_MEMORIES'), IMG = /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i, VID = /\.(mp4|mov|m4v)$/i;
if (!(await stat(root).catch(() => null))?.isDirectory()) { console.error(`Không thấy thư mục ${root}\nDùng: npm run scan -- "đường dẫn tới VTP_MEMORIES"`); process.exit(1); }
const sharp = await import('sharp').then((m) => m.default).catch(() => null);
const other = [], bad = [], list = [];
async function* walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) yield* walk(p); else yield p; } }
let n = 0;
for await (const p of walk(root)) {
  const rel = relative(root, p).split(sep).join('/'), video = VID.test(p);
  if (!IMG.test(p) && !video) { other.push(rel); continue; }
  const s = await stat(p), buf = await readFile(p);
  let ex = null, w = 0, h = 0, phash = '', err = s.size === 0 ? 'File rỗng' : '';
  if (!video && !err) {
    ex = await readExif(buf);
    if (sharp && !/\.hei[cf]$/i.test(p)) try {
      const m = await sharp(buf).metadata();
      [w, h] = (m.orientation ?? 1) >= 5 ? [m.height, m.width] : [m.width, m.height];
      phash = dHash(await sharp(buf, { failOn: 'error' }).rotate().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer());
    } catch (e) { err = 'Không đọc được: ' + e.message.split('\n')[0]; }
  }
  if (err) { bad.push({ file: rel, err }); continue; }
  const t = resolveTaken({ exif: ex, fileName: basename(p), folderPath: join(basename(root), dirname(rel)).split(sep).join('/'), mtime: s.mtimeMs });
  list.push({ id: rel, sha256: await sha256Hex(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), phash, w: w || 4, h: h || 3, bytes: s.size, kind: video ? 'video' : 'image', takenAt: t.takenAt, takenSource: t.source, takenGuessed: t.guessed, folder: dirname(rel) === '.' ? '' : dirname(rel), favorite: false, camera: [ex?.Make, ex?.Model].filter(Boolean).join(' ') });
  if (++n % 100 === 0) console.log(`Đã đọc ${n} file…`);
}
list.sort((a, b) => ((a.takenAt || '9') < (b.takenAt || '9') ? -1 : 1));
const bySha = new Map(); for (const p of list) bySha.set(p.sha256, [...(bySha.get(p.sha256) ?? []), p.id]);
const same = [...bySha.values()].filter((x) => x.length > 1), firstOf = new Set([...bySha.values()].map((x) => x[0])), uniq = list.filter((p) => firstOf.has(p.id));
const near = similarGroups(uniq), byId = new Map(list.map((p) => [p.id, p])), vn = (d) => d.split('-').reverse().join('.');
const events = clusterEvents(uniq).map((e) => {
  const ps = e.photoIds.map((i) => byId.get(i)), f = new Map(); ps.forEach((p) => p.folder && f.set(p.folder, (f.get(p.folder) ?? 0) + 1));
  const top = [...f].sort((a, b) => b[1] - a[1])[0], name = top && top[1] > ps.length * 0.6 ? basename(top[0]) : e.title, from = e.startAt.slice(0, 10), to = e.endAt.slice(0, 10);
  return { suggestedAlbum: name, nameFrom: name === e.title ? 'giờ chụp' : 'tên thư mục', from, to, count: ps.length, cover: suggestCover(ps)?.id, guessedDates: ps.filter((p) => p.takenGuessed).length, layout: ps.length < 4 ? 'Ảnh lớn từng trang' : ps.filter((p) => p.w < p.h).length > ps.length / 2 ? 'Nhiều ảnh dọc: Baby Diary, Wedding hoặc Minimal White' : 'Nhiều ảnh ngang: Travel Journal, Cinematic hoặc Magazine', draft: writeFromTemplate('chapter', 'Ấm áp', { dates: from === to ? vn(from) : `${vn(from)} – ${vn(to)}` }), files: e.photoIds };
});
const years = {}, src = {}; for (const p of uniq) { const y = p.takenAt.slice(0, 4) || 'Chưa rõ'; years[y] = (years[y] ?? 0) + 1; const k = SOURCE_LABEL[p.takenSource]; src[k] = (src[k] ?? 0) + 1; }
const sum = { root, files: list.length, images: list.filter((p) => p.kind === 'image').length, videos: list.filter((p) => p.kind === 'video').length, bytes: list.reduce((a, p) => a + p.bytes, 0), exactDuplicates: list.length - uniq.length, nearGroups: near.length, broken: bad.length, otherFiles: other.length, years, dateSources: src };
await writeFile('vtp-scan-report.json', JSON.stringify({ summary: sum, chapters: Object.keys(years).sort(), events, exactDuplicates: same, nearDuplicates: near, broken: bad, otherFiles: other, photos: list }, null, 1));
const E = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), img = (id) => `<img loading="lazy" src="${E(pathToFileURL(join(root, id)).href)}" alt="${E(id)}" title="${E(id)}">`, gb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : (b / 1e6).toFixed(1) + ' MB');
const row = ([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`;
await writeFile('vtp-scan-report.html', `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Bản xem trước VTP_MEMORIES</title><style>body{max-width:1100px;margin:auto;padding:32px 20px;background:#FAF7F2;color:#3A2E27;font:17px/1.65 Georgia,serif}h1{font-weight:500;font-style:italic;font-size:3rem;margin:.2em 0}h2{font-weight:500;border-top:3px dashed #D9A7A0;padding-top:.8em;margin-top:1.6em}img{height:120px;margin:0 6px 6px 0;object-fit:cover;background:#E8D8C4}table{border-collapse:collapse}td{padding:4px 22px 4px 0}small{color:#7E6A5D}</style><h1>Bản xem trước khi nhập</h1><p>Công cụ chỉ đọc. Chưa có ảnh nào được nhập, sửa hay xóa.</p><table>${[['Thư mục', E(root)], ['Ảnh', sum.images], ['Video', sum.videos], ['Dung lượng', gb(sum.bytes)], ['File giống hệt nhau', sum.exactDuplicates], ['Nhóm gần giống', near.length], ['File lỗi', bad.length], ...Object.entries(src).map(([k, v]) => [E(k), v])].map(row).join('')}</table><h2>Theo năm</h2><p>${Object.entries(years).sort().map(([y, c]) => `${y}: ${c} ảnh`).join(' · ')}</p><h2>Gợi ý ${events.length} album, theo dòng thời gian</h2>${events.map((e) => `<h3>${E(e.suggestedAlbum)}</h3><small>${e.from === e.to ? vn(e.from) : `${vn(e.from)} đến ${vn(e.to)}`} · ${e.count} ảnh · tên lấy từ ${e.nameFrom}${e.guessedDates ? ` · ${e.guessedDates} ảnh có ngày đoán` : ''} · ${E(e.layout)}</small><p>${E(e.draft)}</p><div>${e.files.slice(0, 8).map(img).join('')}</div>`).join('')}${same.length ? `<h2>File giống hệt nhau</h2>${same.map((g) => `<p>${g.map(E).join('<br>')}</p>`).join('')}` : ''}${near.length ? `<h2>Gần giống, bạn chọn giữ tấm nào</h2>${near.map((g) => `<div>${g.map(img).join('')}</div>`).join('')}` : ''}${bad.length ? `<h2>File lỗi</h2>${bad.map((b) => `<p>${E(b.file)}<br><small>${E(b.err)}</small></p>`).join('')}` : ''}<h2>Bước tiếp theo</h2><p>Nếu ổn, mở VTP Memories, vào Thêm ảnh, bật “Giữ cấu trúc thư mục” nếu muốn, rồi kéo cả thư mục vào.</p></html>`);
console.log(`\n${sum.images} ảnh, ${sum.videos} video, ${gb(sum.bytes)}. Trùng ${sum.exactDuplicates}, gần giống ${near.length} nhóm, lỗi ${bad.length}.\nGợi ý ${events.length} album. Mở vtp-scan-report.html để xem trước.${sharp ? '' : '\n(Chưa cài sharp nên không kiểm tra được ảnh lỗi và ảnh gần giống.)'}`);
