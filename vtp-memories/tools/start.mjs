// Chạy VTP Memories ngay trên laptop, không cần mạng hay máy chủ ngoài. Mở bằng VTP-MEMORIES.cmd hoặc: npm start
import { execFileSync, execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url)), mark = join(root, 'dist', '.phien-ban');
// Địa chỉ phải cố định: trình duyệt cất ảnh theo từng địa chỉ, đổi cổng là "mất" album.
const PORT = 5173, URL_ = `http://localhost:${PORT}/`;
process.chdir(root);
const open = () => { if (process.env.VTP_NO_OPEN) return; const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', URL_]] : process.platform === 'darwin' ? ['open', [URL_]] : ['xdg-open', [URL_]]; spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); };
const mine = await fetch(URL_, { signal: AbortSignal.timeout(4000) }).then(async (r) => (await r.text()).includes('VTP Memories') ? 'vtp' : 'other').catch(() => null);
if (mine === 'vtp') { console.log('Ứng dụng đang chạy rồi, mở lại cửa sổ…'); open(); process.exit(0); }
const taken = () => { console.error(`Cổng ${PORT} đang bị chương trình khác dùng. Hãy tắt chương trình đó rồi mở lại.`); process.exit(1); };
if (mine === 'other') taken();

let ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
try { ver += '+' + execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* chép thư mục không kèm git */ }
process.env.VTP_LOCAL = '1'; delete process.env.BASE_PATH;
const old = existsSync(mark) ? readFileSync(mark, 'utf8') : null;
if (old && old !== ver) { console.log('Đang cập nhật thành phần…'); execSync('npm install --no-audit --no-fund --loglevel=error', { stdio: 'inherit' }); }
const { build, preview } = await import('vite');
if (old !== ver) { console.log('Đang chuẩn bị phiên bản mới, chờ vài giây…'); await build({ logLevel: 'error' }); writeFileSync(mark, ver); }
await preview({ logLevel: 'error', preview: { port: PORT, strictPort: true, host: 'localhost' } }).catch(taken);
console.log(`\n  VTP Memories đang chạy tại ${URL_}\n\n  Lần đầu: bấm biểu tượng cài đặt ở cuối thanh địa chỉ để cài thành ứng dụng.\n  Cài xong thì đóng cửa sổ này cũng được, lần sau mở từ màn hình Start.\n`);
open();
