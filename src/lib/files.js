const fs = require('node:fs/promises');
const path = require('node:path');

const KINDS = {
  pdf: ['pdf'],
  image: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg', 'ico', 'tif', 'tiff', 'heic', 'heif'],
  word: ['doc', 'docx', 'docm', 'dot', 'dotx', 'rtf', 'odt'],
  excel: ['xls', 'xlsx', 'xlsm', 'xlsb', 'xltx', 'csv', 'ods'],
  powerpoint: ['ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'odp'],
  text: ['txt', 'log', 'md', 'json', 'xml', 'ini'],
  html: ['html', 'htm'],
};
const EXTENSIONS = Object.values(KINDS).flat();
const extOf = (p) => path.extname(p).slice(1).toLowerCase();
const kindOf = (p) => Object.keys(KINDS).find((k) => KINDS[k].includes(extOf(p))) || null;

/** Mở rộng thư mục thành danh sách file. Trong thư mục chỉ lấy định dạng hỗ trợ. */
async function expand(paths) {
  const out = [];
  async function walk(p, fromFolder) {
    const name = path.basename(p);
    let st;
    try { st = await fs.lstat(p); } catch { return; }
    if (st.isDirectory()) {
      const names = (await fs.readdir(p).catch(() => [])).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
      for (const n of names) await walk(path.join(p, n), true);
    } else if (!fromFolder || (st.isFile() && kindOf(p) && !name.startsWith('~$') && !name.startsWith('.'))) {
      out.push(p);
    }
  }
  for (const p of paths) await walk(p, false);
  return out;
}

function imageType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'png';
  const b4 = buf.subarray(0, 4).toString('latin1');
  if (b4 === 'II*\0' || b4 === 'MM\0*') return 'tiff';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp' && /^(hei|hev|mif1|msf1)/.test(buf.subarray(8, 12).toString('latin1'))) return 'heic';
  return 'other';
}

/** Hướng chụp EXIF (1 = bình thường) của file JPEG. */
function jpegOrientation(buf) {
  let p = 2;
  while (p + 4 < buf.length && buf[p] === 0xff) {
    const marker = buf[p + 1];
    if (marker === 0xda) break;
    const len = buf.readUInt16BE(p + 2);
    if (marker === 0xe1 && buf.subarray(p + 4, p + 10).toString('latin1') === 'Exif\0\0') {
      try {
        const t = buf.subarray(p + 10, p + 2 + len);
        const le = t.toString('latin1', 0, 2) === 'II';
        const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
        const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
        const ifd = u32(4);
        for (let i = 0; i < u16(ifd); i++) {
          const e = ifd + 2 + i * 12;
          if (u16(e) === 0x0112) return u16(e + 8);
        }
      } catch { /* EXIF hỏng: bỏ qua */ }
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}

/** docx/xlsx/pptx có mật khẩu mở file được bọc trong OLE chứa luồng "EncryptedPackage". */
function isEncryptedOffice(buf) {
  return buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))
    && buf.includes(Buffer.from('EncryptedPackage', 'utf16le'));
}

function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1258').decode(buf); }
}

const safeName = (s) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || 'file';

/** Tên file .pdf chưa tồn tại trong thư mục: "a.pdf", "a (2).pdf"... */
async function freePath(dir, base) {
  for (let i = 1; ; i++) {
    const p = path.join(dir, `${safeName(base)}${i > 1 ? ` (${i})` : ''}.pdf`);
    try { await fs.access(p); } catch { return p; }
  }
}

module.exports = { KINDS, EXTENSIONS, extOf, kindOf, expand, imageType, jpegOrientation, isEncryptedOffice, decodeText, freePath, safeName };
