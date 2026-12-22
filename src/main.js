const { app, BrowserWindow, dialog, ipcMain, nativeImage, protocol, session, shell } = require('electron');
const fs = require('node:fs/promises');
const fss = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Worker } = require('node:worker_threads');
const F = require('./lib/files');
const office = require('./lib/office');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const PDFJS = path.dirname(require.resolve('pdfjs-dist/package.json'));
const workDir = fss.mkdtempSync(path.join(os.tmpdir(), 'xuong-pdf-'));
const docs = new Map(); // id -> { source, name, kind, pdf }
// Ứng dụng không tự gọi mạng cho bất kỳ việc gì.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
let win = null;
let engines = null;
let dirty = false;
let lastOutput = null;

const fail = (message, code) => { throw Object.assign(new Error(message), { code }); };

function pdfWorker(op, args) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'lib', 'pdf-worker.js'), { workerData: { op, args } });
    w.once('message', (m) => { w.terminate(); m.ok ? resolve(m.value) : reject(Object.assign(new Error(m.message), { code: m.code })); });
    w.once('error', reject);
    w.once('exit', () => reject(new Error('Tiến trình xử lý PDF dừng đột ngột (có thể thiếu bộ nhớ).')));
  });
}

// ---------- Ảnh ----------
function encodeRgba({ data, width, height }, lossless) {
  const bgra = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < bgra.length; i += 4) { const r = bgra[i]; bgra[i] = bgra[i + 2]; bgra[i + 2] = r; }
  const img = nativeImage.createFromBitmap(bgra, { width, height });
  return lossless ? { data: img.toPNG(), type: 'png' } : { data: img.toJPEG(92), type: 'jpg' };
}

async function loadImages(id, buf) {
  const type = F.imageType(buf);
  if (type === 'png' || (type === 'jpg' && F.jpegOrientation(buf) === 1)) return [{ data: buf, type }];
  if (type === 'tiff') {
    const UTIF = require('utif2');
    const ifds = UTIF.decode(buf);
    const out = [];
    for (const ifd of ifds) {
      if (!ifd.t256) continue; // không phải ảnh
      UTIF.decodeImage(buf, ifd);
      out.push(encodeRgba({ data: UTIF.toRGBA8(ifd), width: ifd.width, height: ifd.height }, ifd.t258?.[0] === 1));
      ifd.data = null;
    }
    return out;
  }
  if (type === 'heic') {
    const decode = require('heic-decode');
    return [encodeRgba(await decode({ buffer: buf }))];
  }
  // Các định dạng còn lại (và JPEG có hướng chụp EXIF): nhờ Chromium giải mã.
  const r = await win.webContents.executeJavaScript(`window.rasterize(${JSON.stringify(`/src/${id}`)})`);
  return [{ data: Buffer.from(r.data), type: r.type }];
}

// ---------- HTML / văn bản ----------
async function printPage(file, out) {
  const ses = session.fromPartition('print');
  // Giữ cam kết offline: không tải gì từ mạng khi in trang HTML.
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob):/.test(d.url) }));
  const w = new BrowserWindow({ show: false, webPreferences: { session: ses, sandbox: true, javascript: false, spellcheck: false } });
  try {
    await w.loadFile(file);
    await fs.writeFile(out, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 } }));
  } finally { w.destroy(); }
}

const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ---------- Chuyển đổi ----------
async function convert(id, { password, imageMode, fitWide } = {}) {
  const doc = docs.get(id) || fail('Không tìm thấy file.');
  if (!doc.kind) fail(`Chưa hỗ trợ định dạng .${F.extOf(doc.source)}`);
  const out = path.join(workDir, `${id}.pdf`);
  let buf;
  try { buf = await fs.readFile(doc.source); } catch (e) {
    fail(e.code === 'ENOENT' ? 'File đã bị xóa hoặc di chuyển.' : 'Không đọc được file (có thể đang bị khóa hoặc chưa tải về từ OneDrive).');
  }
  if (!buf.length) fail('File rỗng.');

  if (doc.kind === 'image') {
    const images = await loadImages(id, buf).catch(() => []);
    if (!images.length) fail('Không đọc được ảnh này.');
    await pdfWorker('imagesToPdf', { images, mode: imageMode, out });
  } else if (doc.kind === 'text') {
    const html = path.join(workDir, `${id}.html`);
    await fs.writeFile(html, `<!doctype html><meta charset="utf-8"><style>pre{font:10.5pt/1.5 Consolas,"DejaVu Sans Mono",monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:0}</style><pre>${escapeHtml(F.decodeText(buf))}</pre>`);
    await printPage(html, out);
  } else if (doc.kind === 'html') {
    await printPage(doc.source, out);
  } else if (doc.kind !== 'pdf') {
    if (F.isEncryptedOffice(buf)) fail('File Office có mật khẩu. Hãy mở bằng Office, bỏ mật khẩu rồi thêm lại.');
    // Làm việc trên bản sao: không đụng file gốc, không vướng file đang mở hay đường dẫn quá dài.
    const ext = F.extOf(doc.source);
    // Giữ tên gốc vì nó có thể được in ở đầu/chân trang (Excel, trường FILENAME của Word).
    const copyDir = path.join(workDir, id);
    await fs.mkdir(copyDir, { recursive: true });
    const copy = path.join(copyDir, `${path.parse(doc.name).name.slice(0, 80).trim().replaceAll('[', '(').replaceAll(']', ')')}.${ext}`);
    await fs.copyFile(doc.source, copy);
    await fs.chmod(copy, 0o600);
    if (ext === 'csv') await fs.writeFile(copy, `\ufeff${F.decodeText(buf).replace(/^\ufeff/, '')}`);
    engines ||= await office.detect();
    await office.officeToPdf({ kind: doc.kind, input: copy, out, engines, workDir, fitWide, autoFit: ext === 'csv' });
    await fs.rm(copyDir, { recursive: true, force: true }).catch(() => {});
  }
  // Mọi kết quả đều đi qua bước kiểm tra này trước khi vào khay trang.
  const { pages } = await pdfWorker('importPdf', { input: doc.kind === 'pdf' ? doc.source : out, out, password });
  doc.pdf = out;
  return { pages };
}

// ---------- Xuất ----------
const toItems = (pages) => pages.map((p) => ({ path: docs.get(p.file).pdf, index: p.index, rotation: p.rotation }));

async function writeMerged(pages, out) {
  try {
    await pdfWorker('merge', { items: toItems(pages), out, title: path.basename(out, '.pdf') });
  } catch (e) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) fail(`Không ghi được "${path.basename(out)}". File đang mở ở chương trình khác hoặc thư mục không cho ghi.`);
    if (e.code === 'ENOSPC') fail('Ổ đĩa đã đầy.');
    throw e;
  }
}

const startDir = () => lastOutput || app.getPath('documents');

const handlers = {
  engines: async () => {
    engines = await office.detect();
    return { word: engines.word, excel: engines.excel, powerpoint: engines.powerpoint, libreoffice: !!engines.libreoffice };
  },
  pick: async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Chọn file cần đưa vào', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Tài liệu và ảnh', extensions: F.EXTENSIONS }, { name: 'Tất cả', extensions: ['*'] }],
    });
    return r.filePaths;
  },
  register: async (paths) => (await F.expand(paths)).map((source) => {
    const id = randomUUID();
    const doc = { source, name: path.basename(source), kind: F.kindOf(source) };
    docs.set(id, doc);
    return { id, name: doc.name, kind: doc.kind };
  }),
  registerImage: async (bytes) => {
    const id = randomUUID();
    const source = path.join(workDir, `${id}.png`);
    await fs.writeFile(source, bytes);
    const name = `Ảnh dán ${new Date().toLocaleTimeString('vi-VN').replaceAll(':', '.')}.png`;
    docs.set(id, { source, name, kind: 'image' });
    return { id, name, kind: 'image' };
  },
  convert,
  exportMerged: async (pages, name) => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Lưu PDF đã ghép', defaultPath: path.join(startDir(), `${F.safeName(name)}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled) return null;
    lastOutput = path.dirname(r.filePath);
    await writeMerged(pages, r.filePath);
    return { path: r.filePath };
  },
  exportEach: async (groups) => {
    const r = await dialog.showOpenDialog(win, { title: 'Chọn thư mục lưu các file PDF', defaultPath: startDir(), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    [lastOutput] = r.filePaths;
    let first = null;
    for (const g of groups) {
      const out = await F.freePath(lastOutput, path.parse(docs.get(g.file).name).name);
      await writeMerged(g.pages, out);
      first ||= out;
    }
    return { path: first, count: groups.length };
  },
  reveal: async (p) => shell.showItemInFolder(p),
  open: async (p) => { if (/\.pdf$/i.test(p)) await shell.openPath(p); },
};

for (const [name, fn] of Object.entries(handlers)) {
  ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, value: await fn(...args) }; } catch (e) {
      console.error(name, e);
      return { ok: false, error: { message: e.message, code: e.code } };
    }
  });
}
ipcMain.on('dirty', (_e, v) => { dirty = v; });

// ---------- Giao thức nội bộ app:// ----------
const MIME = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', pdf: 'application/pdf', wasm: 'application/wasm', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg' };
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' blob: data:; font-src 'self' data: blob:; style-src 'self' 'unsafe-inline'";

async function serve(req) {
  const [, area, ...rest] = decodeURIComponent(new URL(req.url).pathname).split('/');
  let file;
  if (area === 'doc') file = docs.get(rest[0])?.pdf;
  else if (area === 'src') file = docs.get(rest[0])?.source;
  else {
    const root = { ui: path.join(__dirname, 'ui'), pdfjs: PDFJS }[area];
    const full = root && path.join(root, ...rest);
    if (full && full.startsWith(root + path.sep)) file = full;
  }
  if (!file) return new Response(null, { status: 404 });
  try {
    return new Response(await fs.readFile(file), { headers: { 'content-type': MIME[F.extOf(file)] || 'application/octet-stream', 'content-security-policy': CSP } });
  } catch { return new Response(null, { status: 404 }); }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 900, minHeight: 560, backgroundColor: '#dfe5e4', autoHideMenuBar: true, title: 'Xưởng PDF',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, spellcheck: false },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!dirty) return;
    const pick = dialog.showMessageBoxSync(win, {
      type: 'question', message: 'Thoát khi chưa xuất PDF?', detail: 'Thứ tự và góc xoay trang bạn đã sắp sẽ mất.', buttons: ['Ở lại', 'Thoát'], defaultId: 0, cancelId: 0, noLink: true,
    });
    if (pick === 0) e.preventDefault();
  });
  win.on('closed', () => { win = null; app.quit(); });
  win.loadURL('app://local/ui/index.html');
}

if (!app.requestSingleInstanceLock()) app.exit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { protocol.handle('app', serve); createWindow(); });
  app.on('window-all-closed', () => { if (!win) app.quit(); });
  app.on('quit', () => { try { fss.rmSync(workDir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* Windows tự dọn thư mục tạm */ } });
}
