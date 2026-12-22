// Word/Excel/PowerPoint -> PDF: ưu tiên Microsoft Office trên máy, dự phòng LibreOffice.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const TIMEOUT = 4 * 60 * 1000;
const PROG = { word: 'Word.Application', excel: 'Excel.Application', powerpoint: 'PowerPoint.Application' };
const SCRIPT = path.join(__dirname, 'office.ps1').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

const regHas = (key) => new Promise((res) => execFile('reg', ['query', key], { windowsHide: true }, (e) => res(!e)));

function findLibreOffice() {
  const candidates = process.platform === 'win32'
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((d) => path.join(d, 'LibreOffice', 'program', 'soffice.exe'))
    : ['/usr/bin/soffice', '/usr/bin/libreoffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function detect() {
  const e = { word: false, excel: false, powerpoint: false, libreoffice: findLibreOffice() };
  if (process.platform === 'win32') {
    await Promise.all(Object.keys(PROG).map(async (k) => { e[k] = await regHas(`HKCR\\${PROG[k]}\\CLSID`); }));
  }
  return e;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let out = '', err = '', timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    const timer = setTimeout(() => {
      timedOut = true;
      const pid = /PID:(\d+)/.exec(out)?.[1];
      if (pid) execFile('taskkill', ['/F', '/PID', pid], { windowsHide: true }, () => {});
      child.kill('SIGKILL');
    }, TIMEOUT);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error('Quá 4 phút chưa chuyển xong. Hãy thử mở file bằng Office xem có hộp thoại nào đang chờ không.'));
      else if (code) reject(new Error(err.trim().split('\n')[0] || `Mã lỗi ${code}`));
      else resolve(out);
    });
  });
}

async function viaOffice(kind, input, out, opts) {
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Kind', kind, '-In', input, '-Out', out];
  if (opts.fitWide) args.push('-FitWide');
  if (opts.autoFit) args.push('-AutoFit');
  await run('powershell.exe', args);
}

async function viaLibre(bin, input, out, workDir) {
  const outDir = path.join(workDir, 'lo-out');
  // Hồ sơ riêng để vẫn chạy được khi người dùng đang mở LibreOffice.
  await run(bin, [`-env:UserInstallation=${pathToFileURL(path.join(workDir, 'lo-profile'))}`, '--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, input]);
  const made = path.join(outDir, `${path.basename(input, path.extname(input))}.pdf`);
  if (!fs.existsSync(made)) throw new Error('LibreOffice không đọc được file này.');
  fs.renameSync(made, out);
}

async function officeToPdf({ kind, input, out, engines, workDir, ...opts }) {
  let first;
  if (engines[kind]) {
    try {
      await viaOffice(kind, input, out, opts);
      if (fs.existsSync(out)) return;
      first = new Error('Office không tạo được file PDF.');
    } catch (e) { first = e; }
  }
  if (engines.libreoffice) return viaLibre(engines.libreoffice, input, out, workDir);
  throw first || new Error('Máy chưa có Microsoft Office hoặc LibreOffice để đọc loại file này.');
}

module.exports = { detect, officeToPdf };
