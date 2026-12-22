const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ops = require('../src/lib/pdf-ops');
const F = require('../src/lib/files');
const { PDFDocument } = require('@cantoo/pdf-lib');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xp-unit-'));
execFileSync('python3', [path.join(__dirname, 'fixtures.py'), dir]);
const f = (n) => path.join(dir, n);
const words = (p) => execFileSync('pdftotext', [p, '-']).toString().split(/\s+/).filter(Boolean);
test.after(() => fs.rmSync(dir, { recursive: true }));

test('ghép đúng thứ tự, đúng góc xoay', async () => {
  const s = f('goc.pdf');
  await ops.merge({ items: [{ path: s, index: 3, rotation: 90 }, { path: s, index: 0, rotation: 0 }, { path: s, index: 2, rotation: 180 }, { path: s, index: 1, rotation: 270 }], out: f('o.pdf') });
  assert.deepEqual(words(f('o.pdf')).sort(), ['P1', 'P2', 'P3', 'P4']);
  const d = await PDFDocument.load(fs.readFileSync(f('o.pdf')));
  assert.deepEqual(d.getPages().map((p) => p.getRotation().angle), [90, 0, 180, 270]);
  // ghép lại lần nữa: góc cộng dồn
  await ops.merge({ items: [{ path: f('o.pdf'), index: 0, rotation: 270 }], out: f('o2.pdf') });
  assert.deepEqual(words(f('o2.pdf')), ['P4']);
  assert.equal((await PDFDocument.load(fs.readFileSync(f('o2.pdf')))).getPage(0).getRotation().angle, 0);
});

test('PDF có mật khẩu', async () => {
  await assert.rejects(ops.importPdf({ input: f('khoa.pdf'), out: f('k.pdf') }), { code: 'NEED_PASSWORD' });
  await assert.rejects(ops.importPdf({ input: f('khoa.pdf'), out: f('k.pdf'), password: 'sai' }), { code: 'WRONG_PASSWORD' });
  await ops.importPdf({ input: f('khoa.pdf'), out: f('k.pdf'), password: 'abc123' });
  assert.deepEqual(words(f('k.pdf')), ['P1', 'P2']);
  await ops.importPdf({ input: f('chi-doc.pdf'), out: f('c.pdf') });
  assert.deepEqual(words(f('c.pdf')), ['P1']);
});

test('PDF hỏng báo lỗi', () => assert.rejects(ops.importPdf({ input: f('hong.pdf'), out: f('h.pdf') }), { code: 'BAD_PDF' }));

test('nhận diện file', async () => {
  assert.equal(F.jpegOrientation(fs.readFileSync(f('điện thoại.jpg'))), 6);
  assert.equal(F.imageType(fs.readFileSync(f('scan.tif'))), 'tiff');
  assert.equal(F.kindOf('A.DOCX'), 'word');
  assert.equal(F.decodeText(Buffer.from([0xfe, 0xff, 0, 65])), 'A');
  fs.writeFileSync(f('trung.pdf'), '');
  assert.equal(await F.freePath(dir, 'trung'), f('trung (2).pdf'));
  assert.ok(!(await F.expand([dir])).some((p) => p.endsWith('.dwg')));
  assert.equal(F.isEncryptedOffice(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.from('EncryptedPackage', 'utf16le')])), true);
});
