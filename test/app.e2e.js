// Chạy ứng dụng thật với bộ file mẫu. Cần playwright, LibreOffice, python3; trên Linux chạy qua xvfb-run.
const { _electron } = require('playwright');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xp-e2e-'));
  const inDir = path.join(dir, 'in'), outDir = path.join(dir, 'out');
  const shots = process.env.SHOTS || dir;
  fs.mkdirSync(outDir);
  execFileSync('python3', [path.join(__dirname, 'fixtures.py'), inDir]);
  const app = await _electron.launch({ executablePath: process.env.APP_EXE || require('electron'), args: process.env.APP_EXE ? ['--no-sandbox'] : ['--no-sandbox', path.join(__dirname, '..')], env: { ...process.env, NODE_OPTIONS: '' } });
  const w = await app.firstWindow();
  const problems = [];
  w.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  w.on('pageerror', (e) => problems.push(String(e)));
  await w.waitForSelector('#empty');
  assert.equal(await w.textContent('#credit'), 'Vibe Code: Vũ Thế Phương');
  await w.screenshot({ path: path.join(shots, '1-empty.png') });
  const names = ['Biên bản.docx', 'Khối lượng.xlsx', 'Slide.pptx', 'điện thoại.jpg', 'ngang.png', 'anh.webp', 'scan.tif', 'fax.tiff', 'dữ liệu.csv', 'ghi chú.txt', 'goc.pdf', 'khoa.pdf', 'chi-doc.pdf', 'hong.pdf', 'ban ve.dwg'];
  const stub = (method, value) => app.evaluate(({ dialog }, [m, v]) => { dialog[m] = async () => v; }, [method, value]);
  await stub('showOpenDialog', { canceled: false, filePaths: names.map((n) => path.join(inDir, n)) });
  await w.click('#add');
  await w.waitForFunction((n) => document.querySelectorAll('#files li').length === n && !/đang chuyển/.test(document.querySelector('#status').textContent), names.length, { timeout: 180000 });
  const states = await w.$$eval('#files li', (l) => l.map((n) => `${n.querySelector('.fname').textContent}: ${n.querySelector('.fstate').textContent}`));
  console.log(states.join('\n'));
  assert.match(states[13], /hỏng/); assert.match(states[14], /Chưa hỗ trợ/); assert.match(states[11], /mật khẩu/); assert.match(states[6], /2 trang/);
  await w.fill('#files input', 'sai'); await w.press('#files input', 'Enter');
  await w.waitForFunction(() => /không đúng/.test(document.querySelector('#files').textContent));
  await w.fill('#files input', 'abc123'); await w.press('#files input', 'Enter');
  await w.waitForSelector('.page[title^="khoa.pdf"]');
  const order = () => w.$$eval('.page', (l) => l.map((n) => n.title));
  let o = await order();
  assert.deepEqual(o.slice(-7), ['goc.pdf, trang 1', 'goc.pdf, trang 2', 'goc.pdf, trang 3', 'goc.pdf, trang 4', 'khoa.pdf, trang 1', 'khoa.pdf, trang 2', 'chi-doc.pdf, trang 1']);
  const total = o.length;

  const pg = (t) => w.locator(`.page[title="${t}"]`);
  // Thu nhỏ để điểm đầu và cuối cùng nằm trong màn hình khi kéo
  await w.fill('#zoom', '120');
  // Kéo 2 trang goc.pdf (chọn bằng Ctrl) lên đầu
  await pg('goc.pdf, trang 3').click(); await pg('goc.pdf, trang 4').click({ modifiers: ['Control'] });
  await pg('goc.pdf, trang 4').dragTo(w.locator('.page').first(), { targetPosition: { x: 10, y: 80 } });
  o = await order(); assert.deepEqual(o.slice(0, 2), ['goc.pdf, trang 3', 'goc.pdf, trang 4']);
  await w.click('[data-act=right]');
  await pg('goc.pdf, trang 4').click(); await w.click('[data-act=flip]');         // 90 + 180
  await pg('Khối lượng.xlsx, trang 1').click(); await w.keyboard.press('Delete');
  assert.equal((await order()).length, total - 1);
  await w.keyboard.press('Control+z'); assert.equal((await order()).length, total);
  await w.keyboard.press('Control+z');                                            // bỏ xoay 180
  await pg('goc.pdf, trang 3').click(); await w.keyboard.press('Alt+ArrowRight'); // đổi chỗ 3 và 4
  o = await order(); assert.deepEqual(o.slice(0, 2), ['goc.pdf, trang 4', 'goc.pdf, trang 3']);
  await w.waitForFunction(() => document.querySelectorAll('.sheet img').length > 8, null, { timeout: 30000 });
  await w.waitForTimeout(800);
  const spill = await w.$$eval('.sheet img', (l) => l.filter((i) => { const a = i.getBoundingClientRect(), b = i.parentNode.getBoundingClientRect(); return a.bottom > b.bottom + 1 || a.right > b.right + 1; }).length);
  assert.equal(spill, 0, 'ảnh trang tràn khung');
  await w.screenshot({ path: path.join(shots, '2-pages.png') });
  await pg('goc.pdf, trang 4').dblclick(); await w.waitForTimeout(700);
  await w.screenshot({ path: path.join(shots, '3-view.png') });
  await w.click('[data-v=close]');

  const merged = path.join(outDir, 'ghep.pdf');
  await stub('showSaveDialog', { canceled: false, filePath: merged });
  await w.click('#merged'); await w.waitForSelector('#toast:not([hidden])');
  const text = execFileSync('pdftotext', ['-layout', merged, '-']).toString().split('\f').slice(0, -1);
  assert.equal(text.length, total);
  assert.ok(text.join().includes('Biên bản nghiệm thu')); assert.ok(text.join().includes('Tua bin số 1')); assert.doesNotMatch(text.join(), /[0-9a-f]{8}-[0-9a-f]{4}-/); assert.ok(text.join().includes('<b>không phải thẻ</b>'));
  const info = execFileSync('pdfinfo', ['-l', '3', merged]).toString();
  assert.match(info, /Page\s+1 rot:\s+90[\s\S]*Page\s+2 rot:\s+90[\s\S]*Page\s+3 rot:\s+0/);
  execFileSync('pdftoppm', ['-r', '30', '-png', merged, path.join(shots, 'merged')]);

  await w.evaluate(() => { document.querySelector('#files').scrollTop = 0; });
  // Đổi thứ tự file kéo theo khối trang
  await w.locator('#files li', { hasText: 'Slide.pptx' }).dragTo(w.locator('#files li').first(), { targetPosition: { x: 40, y: 4 } });
  o = await order(); assert.ok(o[0].startsWith('Slide') && o[1].startsWith('Biên bản') && o.at(-1).startsWith('chi-doc'), o.slice(0, 5).join('|'));
  await w.click('#closeToast');
  await stub('showOpenDialog', { canceled: false, filePaths: [outDir] });
  await w.click('#each'); await w.waitForSelector('#toast:not([hidden])');
  const outs = fs.readdirSync(outDir); console.log(outs);
  assert.equal(outs.length, 14); // 13 file đọc được + ghep.pdf
  assert.deepEqual(problems, []);
  await app.evaluate(({ app: a }) => a.exit()).catch(() => {});
  if (shots !== dir) console.log('Ảnh chụp:', shots);
  fs.rmSync(dir, { recursive: true });
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
