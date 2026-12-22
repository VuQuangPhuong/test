// Các phép xử lý PDF thuần (không phụ thuộc Electron) - chạy trong worker thread.
const fs = require('node:fs/promises');
const { PDFDocument, degrees } = require('@cantoo/pdf-lib');

const A4 = [595.28, 841.89];
const MARGIN = 28.35; // 10 mm

const coded = (code, message) => Object.assign(new Error(message), { code });

/** Kiểm tra PDF nguồn; nếu có mật khẩu thì ghi bản đã giải mã ra `out`. */
async function importPdf({ input, out, password }) {
  const bytes = await fs.readFile(input);
  let doc;
  let encrypted = false;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (!/encrypt|password/i.test(`${e.name} ${e.message}`)) throw coded('BAD_PDF', 'File PDF bị hỏng hoặc không đúng định dạng.');
    encrypted = true;
    try {
      doc = await PDFDocument.load(bytes, { password: password || '', updateMetadata: false });
    } catch {
      throw coded(password ? 'WRONG_PASSWORD' : 'NEED_PASSWORD', password ? 'Mật khẩu không đúng.' : 'PDF có mật khẩu.');
    }
  }
  let pages;
  try { pages = doc.getPageCount(); } catch { throw coded('BAD_PDF', 'File PDF bị hỏng hoặc không đúng định dạng.'); }
  if (!pages) throw coded('BAD_PDF', 'File PDF không có trang nào.');
  await fs.writeFile(out, encrypted ? await doc.save() : bytes);
  return { pages };
}

/** Mỗi ảnh thành một trang. mode: 'a4' (tự chọn dọc/ngang) hoặc 'original'. */
async function imagesToPdf({ images, mode, out }) {
  const doc = await PDFDocument.create();
  for (const { data, type } of images) {
    const img = type === 'png' ? await doc.embedPng(data) : await doc.embedJpg(data);
    if (mode === 'original') {
      // 96 px = 1 inch; PDF giới hạn cạnh trang 14400 pt
      const k = Math.min(0.75, 14400 / Math.max(img.width, img.height));
      const size = [img.width * k, img.height * k];
      doc.addPage(size).drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
    } else {
      const [w, h] = img.width > img.height ? [A4[1], A4[0]] : A4;
      const k = Math.min((w - 2 * MARGIN) / img.width, (h - 2 * MARGIN) / img.height, 1);
      const iw = img.width * k, ih = img.height * k;
      doc.addPage([w, h]).drawImage(img, { x: (w - iw) / 2, y: (h - ih) / 2, width: iw, height: ih });
    }
  }
  await fs.writeFile(out, await doc.save());
  return { pages: images.length };
}

/** items: [{ path, index, rotation }] theo đúng thứ tự xuất ra. */
async function merge({ items, out, title }) {
  const target = await PDFDocument.create();
  target.setTitle(title || 'PDF');
  target.setProducer('Xuong PDF');
  target.setCreator('Xuong PDF');
  const bySource = new Map();
  items.forEach((it, pos) => {
    if (!bySource.has(it.path)) bySource.set(it.path, []);
    bySource.get(it.path).push(pos);
  });
  const result = new Array(items.length);
  for (const [path, positions] of bySource) {
    const src = await PDFDocument.load(await fs.readFile(path), { updateMetadata: false });
    // Sao chép một lượt cho mỗi nguồn để font/ảnh dùng chung không bị nhân bản.
    const copied = await target.copyPages(src, positions.map((p) => items[p].index));
    positions.forEach((p, i) => { result[p] = copied[i]; });
  }
  result.forEach((page, i) => {
    const angle = (((page.getRotation().angle + (items[i].rotation || 0)) % 360) + 360) % 360;
    page.setRotation(degrees(angle));
    target.addPage(page);
  });
  await fs.writeFile(out, await target.save());
  return { pages: result.length };
}

module.exports = { importPdf, imagesToPdf, merge };
