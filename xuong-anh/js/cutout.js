// Tách nền ngay trên máy. Chạy trong worker; nếu worker bị chặn thì import thẳng module này.
const base = new URL('../vendor/', import.meta.url);
const PARTS = ['ort.wasm', 'model-0.bin', 'model-1.bin'], TOTAL = 55e6;
let session, ort;

async function bytes(name, tick) {
  const r = await fetch(new URL(name, base));
  if (!r.ok) throw new Error(`Không tải được ${name} (${r.status})`);
  const rd = r.body.getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; tick(value.length); }
  const b = new Uint8Array(n); let o = 0; for (const c of out) { b.set(c, o); o += c.length; }
  return b;
}
function load(progress) {
  return session ||= (async () => {
    let got = 0;
    const tick = n => { got += n; progress(Math.min(.99, got / TOTAL)); };
    const [wasm, a, b] = await Promise.all(PARTS.map(p => bytes(p, tick)));
    ort = await import(new URL('ort.mjs', base).href);
    ort.env.wasm.wasmPaths = { mjs: new URL('ort-wasm-simd-threaded.mjs', base).href }; ort.env.wasm.wasmBinary = wasm.buffer; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
    const m = new Uint8Array(a.length + b.length); m.set(a); m.set(b, a.length);
    return ort.InferenceSession.create(m, { executionProviders: ['wasm'] });
  })().catch(e => { session = null; throw e; });
}

// Màu chủ đạo ở viền ảnh. Trả về null nếu viền không đồng màu (ảnh chụp thật).
function borderColors({ data: d, width: w, height: h }) {
  const bins = new Map(); let n = 0, clear = 0;
  const add = i => {
    n++; if (d[i + 3] < 128) { clear++; return; }
    const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, b = bins.get(k) || [0, 0, 0, 0];
    b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; bins.set(k, b);
  };
  const sx = Math.max(1, w / 400 | 0), sy = Math.max(1, h / 400 | 0);
  for (let x = 0; x < w; x += sx) for (const y of [1, h - 2]) add((y * w + x) * 4);
  for (let y = 0; y < h; y += sy) for (const x of [1, w - 2]) add((y * w + x) * 4);
  if (clear > n * .2) return { clear: true };
  const top = [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, 8), pal = [];
  for (const b of top) {
    const c = [b[1] / b[0], b[2] / b[0], b[3] / b[0]], near = pal.find(p => Math.hypot(p.c[0] - c[0], p.c[1] - c[1], p.c[2] - c[2]) < 24);
    if (near) near.n += b[0]; else pal.push({ c, n: b[0] });
  }
  let sum = 0; const keep = [];
  for (const p of pal.sort((a, b) => b.n - a.n).slice(0, 2)) { if (p.n > n * .08) { keep.push(p.c); sum += p.n; } }
  return { pal: keep, flat: sum > n * .86 };
}

// Nền một màu (hoặc ô caro giả trong suốt): loang từ mép vào, giữ phần trắng nằm trong hình.
function flatAlpha({ data: d, width: w, height: h }, pal, tol) {
  const N = w * h, a = new Uint8ClampedArray(N).fill(255), seen = new Uint8Array(N), st = new Int32Array(N); let top = 0;
  const dist = i => { let m = 1e9; for (const c of pal) { const q = Math.hypot(d[i * 4] - c[0], d[i * 4 + 1] - c[1], d[i * 4 + 2] - c[2]); if (q < m) m = q; } return m; };
  const soft = tol * 2.6;
  const go = i => { if (seen[i]) return; seen[i] = 1; const q = dist(i); if (q <= tol) { a[i] = 0; st[top++] = i; } else if (q < soft) a[i] = 255 * (q - tol) / (soft - tol); };
  for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
  while (top) {
    const i = st[--top], x = i % w;
    if (x) go(i - 1); if (x < w - 1) go(i + 1); if (i >= w) go(i - w); if (i < N - w) go(i + w);
  }
  // Bỏ ám màu nền ở viền mờ
  const c = pal[0];
  for (let i = 0; i < N; i++) if (a[i] > 8 && a[i] < 250) { const q = a[i] / 255; for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.max(0, Math.min(255, (d[i * 4 + j] - c[j] * (1 - q)) / q)); }
  return a;
}

// Bỏ các mảnh vụn rời, nhỏ hơn 4% mảng lớn nhất.
function dropBits(y, M) {
  const id = new Int32Array(M * M), st = new Int32Array(M * M), size = [0]; let n = 0;
  for (let s = 0; s < id.length; s++) {
    if (id[s] || y[s] < .1) continue;
    let top = 1, c = 0; st[0] = s; id[s] = ++n;
    while (top) { const i = st[--top], x = i % M; c++; for (const j of [x ? i - 1 : -1, x < M - 1 ? i + 1 : -1, i - M, i + M]) if (j >= 0 && j < id.length && !id[j] && y[j] >= .1) { id[j] = n; st[top++] = j; } }
    size.push(c);
  }
  let big = 0; for (const c of size) big = Math.max(big, c);
  for (let i = 0; i < id.length; i++) if (id[i] && size[id[i]] < big * .04) y[i] = 0;
}
async function aiAlpha(img, progress) {
  const s = await load(progress); progress(1);
  const { data: d, width: w, height: h } = img, M = 1024;
  const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(img, 0, 0);
  const r = new OffscreenCanvas(M, M), g = r.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, M, M); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, M, M);
  const px = g.getImageData(0, 0, M, M).data, x = new Float32Array(3 * M * M);
  for (let i = 0, n = M * M; i < n; i++) for (let j = 0; j < 3; j++) x[j * n + i] = (px[i * 4 + j] - 128) / 256;
  const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, M, M]) }), y = res[s.outputNames[0]].data;
  dropBits(y, M);
  const im = g.createImageData(M, M);
  for (let i = 0; i < M * M; i++) { im.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (y[i] - .06) / .86)); }
  g.putImageData(im, 0, 0);
  const o = new OffscreenCanvas(w, h), og = o.getContext('2d', { willReadFrequently: true });
  og.imageSmoothingQuality = 'high'; og.drawImage(r, 0, 0, w, h);
  const od = og.getImageData(0, 0, w, h).data, a = new Uint8ClampedArray(w * h);
  for (let i = 0; i < a.length; i++) a[i] = Math.min(od[i * 4 + 3], d[i * 4 + 3]);
  return a;
}

// mode: auto | ai | flat | light (light: chỉ xử lý nền một màu, không gọi mô hình). Trả về ảnh PNG đã cắt sát hình.
export async function cutout(blob, { mode = 'auto', tol = 16 } = {}, progress = () => {}) {
  const b = await createImageBitmap(blob), s = Math.min(1, 4096 / Math.max(b.width, b.height)), w = Math.round(b.width * s), h = Math.round(b.height * s);
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); b.close();
  const img = g.getImageData(0, 0, w, h), info = borderColors(img);
  let used = mode;
  if (mode === 'auto' || mode === 'light') used = info.clear ? 'none' : info.flat ? 'flat' : mode === 'auto' ? 'ai' : 'none';
  if (used === 'flat' && !info.pal?.length) used = 'none';
  let a = null;
  if (used === 'flat') a = flatAlpha(img, info.pal, tol); else if (used === 'ai') a = await aiAlpha(img, progress);
  if (a) for (let i = 0; i < a.length; i++) img.data[i * 4 + 3] = Math.min(img.data[i * 4 + 3], a[i]);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (img.data[i] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { empty: true, used };
  g.putImageData(img, 0, 0);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, o = new OffscreenCanvas(cw, ch);
  o.getContext('2d').drawImage(c, -x0, -y0);
  return { blob: await o.convertToBlob({ type: 'image/png' }), w: cw, h: ch, x: x0, y: y0, fw: w, fh: h, used };
}
