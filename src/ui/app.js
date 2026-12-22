import * as pdfjs from '/pdfjs/build/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.min.mjs';
const PDF_OPTS = { cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', isEvalSupported: false };
const COLORS = ['#0a7d6d', '#d9822b', '#4667c4', '#b23a6b', '#6d8f1f', '#7a52b3', '#c0452c', '#2089a8', '#8a6a3a', '#53626b'];

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const icon = (id) => { const t = document.createElement('template'); t.innerHTML = `<svg><use href="#i-${id}"/></svg>`; return t.content.firstChild; };

// ---------- Trạng thái ----------
let files = [];           // { id, name, kind, color, state: wait|busy|ready|error|password, error, count }
let pages = [];           // { id, file, index, rotation } - không sửa tại chỗ, luôn tạo mới để hoàn tác
let selected = new Set();
let anchor = null;        // trang mốc cho Shift+bấm
let history = [];
let nextPage = 1, nextColor = 0, lastOut = null, exporting = false;
const fileOf = (id) => files.find((f) => f.id === id);
const mod = (a) => ((a % 360) + 360) % 360;

function remember() { history.push({ files, pages }); if (history.length > 100) history.shift(); api.setDirty(true); }
function undo() {
  const h = history.pop();
  if (!h) return;
  // Giữ lại file được thêm/chuyển xong sau mốc hoàn tác cùng các trang của chúng.
  const known = new Set(h.files.map((f) => f.id));
  const later = files.filter((f) => !known.has(f.id));
  const laterIds = new Set(later.map((f) => f.id));
  files = [...h.files, ...later];
  pages = [...h.pages, ...pages.filter((p) => laterIds.has(p.file))];
  prune(); render();
}
function prune() { const ids = new Set(pages.map((p) => p.id)); selected = new Set([...selected].filter((i) => ids.has(i))); if (!ids.has(anchor)) anchor = null; }

// ---------- Thêm và chuyển đổi ----------
let queue = Promise.resolve();
function enqueue(list) {
  const options = { imageMode: $('imageMode').value, fitWide: $('fitWide').checked };
  for (const f of list) {
    f.color = COLORS[nextColor++ % COLORS.length];
    f.state = 'wait';
    f.options = options;
    files = [...files, f];
    queue = queue.then(() => process(f));
  }
  render();
}
async function process(f, password) {
  if (!files.includes(f)) { f.state = 'error'; f.error = 'Đã bỏ trước khi chuyển xong. Hãy thêm lại file.'; return; }
  f.state = 'busy'; render();
  try {
    const r = await api.convert(f.id, { ...f.options, password });
    f.state = 'ready'; f.count = r.pages;
    const mine = Array.from({ length: r.pages }, (_, index) => ({ id: nextPage++, file: f.id, index, rotation: 0 }));
    // Các mốc hoàn tác cũ chưa biết các trang này.
    history = history.map((h) => (h.files.includes(f) ? { ...h, pages: [...h.pages, ...mine] } : h));
    if (!files.includes(f)) return;
    // Chèn trước trang đầu tiên của file đứng sau trong danh sách (khi file có mật khẩu mở xong muộn).
    const after = new Set(files.slice(files.indexOf(f) + 1).map((x) => x.id));
    const at = pages.findIndex((p) => after.has(p.file));
    pages = at < 0 ? [...pages, ...mine] : pages.toSpliced(at, 0, ...mine);
    api.setDirty(true);
  } catch (e) {
    f.state = /PASSWORD/.test(e.code) ? 'password' : 'error';
    f.error = e.message;
  }
  render();
}
async function addPaths(paths) {
  if (!paths.length) return;
  try {
    const list = await api.register(paths);
    if (!list.length) toast('Thư mục không có file nào ứng dụng đọc được.', true);
    enqueue(list);
  } catch (e) { toast(e.message, true); }
}
/** Main process gọi hàm này để giải mã webp/gif/bmp/avif/svg và JPEG có hướng chụp. */
window.rasterize = async (url) => {
  const raw = await (await fetch(url)).blob();
  const img = new Image();
  img.src = URL.createObjectURL(raw);
  await img.decode();
  const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000;
  const k = Math.min(1, 10000 / Math.max(w, h));
  const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  const jpeg = raw.type === 'image/jpeg';
  const blob = await new Promise((r) => c.toBlob(r, jpeg ? 'image/jpeg' : 'image/png', 0.95));
  return { type: jpeg ? 'jpg' : 'png', data: new Uint8Array(await blob.arrayBuffer()) };
};

// ---------- Vẽ trang ----------
const pdfDocs = new Map();
const thumbs = new Map(); // `${file}:${index}` -> Promise<blob url>
const loadPdf = (id) => { if (!pdfDocs.has(id)) pdfDocs.set(id, pdfjs.getDocument({ url: `/doc/${id}`, ...PDF_OPTS }).promise); return pdfDocs.get(id); };
async function draw(p, canvas, box, extra = 0) {
  const page = await (await loadPdf(p.file)).getPage(p.index + 1);
  const rotation = mod(page.rotate + extra);
  const v = page.getViewport({ scale: 1, rotation });
  const viewport = page.getViewport({ scale: Math.min(box.w / v.width, box.h / v.height), rotation });
  canvas.width = Math.max(1, Math.round(viewport.width)); canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
}
const slots = [Promise.resolve(), Promise.resolve()];
let slot = 0;
function thumb(p) {
  const key = `${p.file}:${p.index}`;
  if (!thumbs.has(key)) {
    const job = slots[slot].then(async () => {
      const c = document.createElement('canvas');
      await draw(p, c, { w: 520, h: 520 });
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      return URL.createObjectURL(blob);
    });
    slots[slot] = job.catch(() => {});
    slot = (slot + 1) % slots.length;
    thumbs.set(key, job);
  }
  return thumbs.get(key);
}
const nodes = new Map();
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    seen.unobserve(e.target);
    const p = pages.find((x) => x.id === +e.target.dataset.id);
    if (!p) continue;
    const { sheet } = nodes.get(p.id);
    thumb(p).then((src) => { sheet.replaceChildren(el('img', { src, alt: '' })); render(); }, () => { sheet.textContent = 'Không vẽ được trang'; });
  }
}, { root: $('table'), rootMargin: '400px' });

function pageNode(p) {
  if (nodes.has(p.id)) return nodes.get(p.id);
  const f = fileOf(p.file);
  const sheet = el('div', { className: 'sheet' });
  const num = el('b');
  const quick = el('div', { className: 'quick' });
  for (const [a, t] of [['left', 'Quay trái'], ['right', 'Quay phải'], ['del', 'Xóa trang']]) {
    const b = el('button', { title: t, tabIndex: -1 }, icon(a));
    b.setAttribute('aria-label', t);
    b.onclick = (e) => { e.stopPropagation(); act(a, new Set([p.id])); };
    b.ondblclick = (e) => e.stopPropagation();
    quick.append(b);
  }
  const swatch = el('i');
  const node = el('div', { className: 'page', draggable: true, tabIndex: 0, title: `${f.name}, trang ${p.index + 1}` },
    sheet, el('div', { className: 'cap' }, num, swatch, el('span', { textContent: f.name })), quick);
  node.style.setProperty('--c', f.color);
  node.dataset.id = p.id;
  node.setAttribute('role', 'option');
  nodes.set(p.id, { node, sheet, num });
  seen.observe(node);
  return nodes.get(p.id);
}

function syncChildren(parent, want) {
  // Chỉ dời node sai chỗ, tránh mất vị trí cuộn và tiêu điểm bàn phím.
  want.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null); });
  while (parent.children.length > want.length) parent.lastChild.remove();
}

const rows = new Map();
function fileNode(f) {
  const state = `${f.state}|${f.count}|${f.error}|${pages.filter((p) => p.file === f.id).length}`;
  const old = rows.get(f.id);
  if (old?.state === state) return old.node;
  const kept = pages.filter((p) => p.file === f.id).length;
  const text = { wait: 'Đang chờ', busy: 'Đang chuyển sang PDF…', ready: kept === f.count ? `${f.count} trang` : `Giữ ${kept} trong ${f.count} trang`, error: f.error, password: f.error }[f.state];
  const body = el('div', { style: 'min-width:0' }, el('div', { className: 'fname', textContent: f.name, title: f.name }),
    el('div', { className: `fstate${/error|password/.test(f.state) ? ' bad' : ''}`, textContent: text }));
  if (f.state === 'password') {
    const input = el('input', { type: 'password', placeholder: 'Mật khẩu PDF' });
    input.setAttribute('aria-label', `Mật khẩu của ${f.name}`);
    const form = el('form', {}, input, el('button', { textContent: 'Mở' }));
    form.onsubmit = (e) => { e.preventDefault(); const pw = input.value; if (pw) queue = queue.then(() => process(f, pw)); };
    body.append(form);
  }
  const rm = el('button', { title: 'Bỏ file này' }, icon('x'));
  rm.setAttribute('aria-label', `Bỏ ${f.name}`);
  rm.onclick = () => { remember(); files = files.filter((x) => x !== f); pages = pages.filter((p) => p.file !== f.id); prune(); render(); };
  const node = el('li', { draggable: f.state !== 'password' }, el('span', { className: 'tab' }), body, rm);
  node.style.setProperty('--c', f.color);
  node.dataset.id = f.id;
  node.ondblclick = () => { const p = pages.find((x) => x.file === f.id); if (p) nodes.get(p.id).node.scrollIntoView({ block: 'center' }); };
  rows.set(f.id, { node, state });
  return node;
}

function render() {
  syncChildren($('files'), files.map(fileNode));
  syncChildren($('grid'), pages.map((p, i) => {
    const { node, sheet, num } = pageNode(p);
    num.textContent = i + 1;
    node.setAttribute('aria-selected', selected.has(p.id));
    const img = sheet.firstElementChild;
    if (img) img.style.transform = p.rotation ? `rotate(${p.rotation}deg)` : '';
    return node;
  }));
  $('empty').hidden = files.length > 0;
  const working = files.filter((f) => /wait|busy/.test(f.state)).length;
  document.querySelectorAll('[data-act]').forEach((b) => { b.disabled = !selected.size; });
  $('undo').disabled = !history.length;
  $('merged').disabled = $('each').disabled = !pages.length || working > 0;
  $('all').hidden = !pages.length;
  $('status').textContent = [
    pages.length && `${pages.length} trang`, selected.size && `đang chọn ${selected.size}`, working && `còn ${working} file đang chuyển`,
    pages.length && !selected.size && 'bấm để chọn, kéo để đổi chỗ, bấm đúp để xem lớn',
  ].filter(Boolean).join(', ');
}

// ---------- Thao tác trang ----------
const TURN = { left: -90, right: 90, flip: 180 };
function act(a, ids = selected) {
  if (!ids.size) return;
  remember();
  if (a === 'del') { pages = pages.filter((p) => !ids.has(p.id)); prune(); }
  // Cộng dồn không quy về 0-359 để hiệu ứng xoay đi đúng chiều; khi xuất sẽ quy đổi.
  else pages = pages.map((p) => (ids.has(p.id) ? { ...p, rotation: p.rotation + TURN[a] } : p));
  render();
}
function movePages(ids, before) { // before: id trang đứng sau vị trí chèn, null = cuối
  if (ids.has(before)) { const i = pages.findIndex((p) => p.id === before); before = pages.slice(i).find((p) => !ids.has(p.id))?.id ?? null; }
  const moving = pages.filter((p) => ids.has(p.id));
  const rest = pages.filter((p) => !ids.has(p.id));
  const at = before === null ? rest.length : rest.findIndex((p) => p.id === before);
  const next = rest.toSpliced(at, 0, ...moving);
  if (next.every((p, i) => p === pages[i])) return;
  remember(); pages = next; render();
}
function nudge(step) {
  const idx = pages.map((p, i) => (selected.has(p.id) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return;
  const to = step < 0 ? idx[0] - 1 : idx.at(-1) + 2;
  if (to < 0 || to > pages.length) return;
  movePages(selected, pages[to]?.id ?? null);
}
$('grid').addEventListener('click', (e) => {
  const id = +e.target.closest('.page')?.dataset.id;
  if (!id) { selected = new Set(); render(); return; }
  if (e.shiftKey && anchor) {
    const [a, b] = [anchor, id].map((x) => pages.findIndex((p) => p.id === x)).sort((x, y) => x - y);
    selected = new Set([...(e.ctrlKey ? selected : []), ...pages.slice(a, b + 1).map((p) => p.id)]);
  } else {
    if (e.ctrlKey || e.metaKey) { selected = new Set(selected); if (!selected.delete(id)) selected.add(id); } else selected = new Set([id]);
    anchor = id;
  }
  render();
});
$('grid').addEventListener('dblclick', (e) => { const n = e.target.closest('.page'); if (n) view(+n.dataset.id); });
document.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => act(b.dataset.act); });
$('undo').onclick = undo;
$('all').onclick = () => { selected = new Set(pages.map((p) => p.id)); render(); };
$('zoom').oninput = (e) => document.documentElement.style.setProperty('--size', `${e.target.value}px`);

// ---------- Kéo thả ----------
let drag = null; // { type: 'page', ids } | { type: 'file', id }
const clearMarks = () => document.querySelectorAll('.before,.after,.over,.over-end').forEach((n) => n.classList.remove('before', 'after', 'over', 'over-end'));
const endDrag = () => { drag = null; clearMarks(); $('drop').hidden = true; document.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging')); };

document.addEventListener('dragstart', (e) => {
  const page = e.target.closest?.('.page'), row = e.target.closest?.('#files li');
  if (page) {
    const id = +page.dataset.id;
    if (!selected.has(id)) { selected = new Set([id]); anchor = id; render(); }
    drag = { type: 'page', ids: new Set(selected) };
    drag.ids.forEach((i) => nodes.get(i).node.classList.add('dragging'));
    if (drag.ids.size > 1) {
      const badge = el('div', { textContent: `${drag.ids.size} trang`, style: 'position:fixed;top:-99px;padding:8px 14px;border-radius:6px;background:#0a5f54;color:#fff;font-weight:600' });
      document.body.append(badge); e.dataTransfer.setDragImage(badge, 20, 20); setTimeout(() => badge.remove());
    }
  } else if (row) drag = { type: 'file', id: row.dataset.id };
  else { e.preventDefault(); return; }
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');
});
/** Vị trí thả: trang gần con trỏ nhất trên cùng hàng, và nửa trái/phải của nó. */
function pageTarget(x, y) {
  let best = null, dist = Infinity;
  for (const p of pages) {
    const r = nodes.get(p.id).node.getBoundingClientRect();
    const dy = Math.max(r.top - y, 0, y - r.bottom), dx = Math.max(r.left - x, 0, x - r.right);
    const d = dy * 1000 + dx;
    if (d < dist) { dist = d; best = { p, after: x > r.left + r.width / 2 }; }
  }
  return best;
}
const rowTarget = (e) => { const n = e.target.closest?.('#files li'); if (!n) return null; const r = n.getBoundingClientRect(); return { n, after: e.clientY > r.top + r.height / 2 }; };
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (!drag) { const has = e.dataTransfer.types.includes('Files'); $('drop').hidden = !has; e.dataTransfer.dropEffect = has ? 'copy' : 'none'; return; }
  clearMarks();
  if (drag.type === 'page') { const t = $('table').contains(e.target) && pageTarget(e.clientX, e.clientY); if (t) nodes.get(t.p.id).node.classList.add(t.after ? 'after' : 'before'); }
  else { const t = rowTarget(e); if (t) t.n.classList.add(t.after ? 'over-end' : 'over'); }
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').hidden = true; });
document.addEventListener('dragend', endDrag);
document.addEventListener('drop', (e) => {
  e.preventDefault();
  const d = drag;
  const dropped = [...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean);
  endDrag();
  if (!d) { addPaths(dropped); return; }
  if (d.type === 'page') {
    const t = $('table').contains(e.target) && pageTarget(e.clientX, e.clientY);
    if (t) movePages(d.ids, t.after ? (pages[pages.indexOf(t.p) + 1]?.id ?? null) : t.p.id);
    return;
  }
  const t = rowTarget(e);
  if (!t || t.n.dataset.id === d.id) return;
  const moving = fileOf(d.id), rest = files.filter((f) => f !== moving);
  const next = rest.toSpliced(rest.findIndex((f) => f.id === t.n.dataset.id) + (t.after ? 1 : 0), 0, moving);
  remember();
  files = next;
  // Đổi thứ tự file thì dời cả khối trang của các file theo.
  const order = new Map(files.map((f, i) => [f.id, i]));
  pages = pages.toSorted((a, b) => order.get(a.file) - order.get(b.file));
  render();
});

// ---------- Xem lớn ----------
let viewing = null, viewJob = 0;
async function view(id) {
  const i = pages.findIndex((p) => p.id === id);
  if (i < 0) return;
  viewing = id;
  const p = pages[i], dlg = $('viewer'), job = ++viewJob;
  if (!dlg.open) dlg.showModal();
  $('vtitle').textContent = `Trang ${i + 1}/${pages.length}: ${fileOf(p.file).name}`;
  dlg.querySelector('[data-v=prev]').disabled = i === 0;
  dlg.querySelector('[data-v=next]').disabled = i === pages.length - 1;
  const body = dlg.querySelector('.vbody'), dpr = devicePixelRatio || 1, c = document.createElement('canvas');
  try { await draw(p, c, { w: (body.clientWidth - 32) * dpr, h: (body.clientHeight - 32) * dpr }, p.rotation); } catch { return; }
  if (job !== viewJob) return;
  c.id = 'vcanvas'; c.style.width = `${c.width / dpr}px`; c.style.height = `${c.height / dpr}px`;
  $('vcanvas').replaceWith(c);
}
function viewAct(a) {
  const i = pages.findIndex((p) => p.id === viewing);
  if (a === 'close') $('viewer').close();
  else if (a === 'prev' || a === 'next') { const p = pages[i + (a === 'next' ? 1 : -1)]; if (p) view(p.id); }
  else { act(a, new Set([viewing])); view(viewing); }
}
$('viewer').onclick = (e) => { const a = e.target.closest('[data-v]')?.dataset.v; if (a) viewAct(a); };

// ---------- Bàn phím, dán ảnh ----------
document.addEventListener('keydown', (e) => {
  if ($('busy').open) { e.preventDefault(); return; }
  if ($('viewer').open) {
    const a = { ArrowLeft: e.ctrlKey ? 'left' : 'prev', ArrowRight: e.ctrlKey ? 'right' : 'next' }[e.key];
    if (a) { e.preventDefault(); viewAct(a); }
    return;
  }
  if (/INPUT|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  const k = e.key;
  let done = true;
  if (e.ctrlKey && k.toLowerCase() === 'a') $('all').click();
  else if (e.ctrlKey && k.toLowerCase() === 'z') undo();
  else if (e.ctrlKey && k.toLowerCase() === 'o') $('add').click();
  else if (e.ctrlKey && k === 'ArrowLeft') act('left');
  else if (e.ctrlKey && k === 'ArrowRight') act('right');
  else if (e.ctrlKey && (k === 'ArrowDown' || k === 'ArrowUp')) act('flip');
  else if (e.altKey && k === 'ArrowLeft') nudge(-1);
  else if (e.altKey && k === 'ArrowRight') nudge(1);
  else if (k === 'Delete') act('del');
  else if (k === 'Escape') { selected = new Set(); render(); }
  else if (k === ' ' && e.target.matches('.page')) e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  else if (k === 'Enter' && e.target.matches('.page')) view(+e.target.dataset.id);
  else done = false;
  if (done) e.preventDefault();
});
document.addEventListener('paste', async (e) => {
  const items = [...e.clipboardData.files];
  const paths = items.map((f) => api.pathOf(f)).filter(Boolean);
  if (paths.length) { addPaths(paths); return; }
  const shot = items.find((f) => f.type.startsWith('image/'));
  if (shot) enqueue([await api.registerImage(new Uint8Array(await shot.arrayBuffer()))]);
});

// ---------- Xuất ----------
function toast(text, bad = false) {
  $('toast').hidden = false; $('toast').classList.toggle('bad', bad);
  $('toast').firstElementChild.textContent = text;
  $('openOut').hidden = $('revealOut').hidden = bad;
}
$('closeToast').onclick = () => { $('toast').hidden = true; };
$('openOut').onclick = () => api.open(lastOut);
$('revealOut').onclick = () => api.reveal(lastOut);
async function exportWith(fn, message) {
  if (exporting) return;
  exporting = true; $('toast').hidden = true; $('busy').showModal();
  try {
    const r = await fn();
    if (r) { lastOut = r.path; api.setDirty(false); toast(message(r)); }
  } catch (e) { toast(e.message, true); } finally { exporting = false; $('busy').close(); }
}
$('busy').oncancel = (e) => e.preventDefault();
const plain = (p) => ({ file: p.file, index: p.index, rotation: mod(p.rotation) });
const baseName = (p) => p.replace(/^.*[\\/]/, '');
$('merged').onclick = () => exportWith(() => api.exportMerged(pages.map(plain), 'Tài liệu ghép'), (r) => `Đã ghép ${pages.length} trang vào ${baseName(r.path)}`);
$('each').onclick = () => exportWith(
  () => api.exportEach(files.map((f) => ({ file: f.id, pages: pages.filter((p) => p.file === f.id).map(plain) })).filter((g) => g.pages.length)),
  (r) => `Đã xuất ${r.count} file PDF`,
);

// Nhớ lựa chọn cho lần mở sau
for (const [id, key] of [['imageMode', 'value'], ['fitWide', 'checked']]) {
  const saved = localStorage.getItem(id);
  if (saved !== null) $(id)[key] = key === 'checked' ? saved === 'true' : saved;
  $(id).onchange = (e) => localStorage.setItem(id, e.target[key]);
}
$('add').onclick = async () => addPaths(await api.pick());
api.engines().then((e) => {
  const ms = [e.word && 'Word', e.excel && 'Excel', e.powerpoint && 'PowerPoint'].filter(Boolean);
  $('engine').textContent = ms.length ? `Chuyển file bằng ${ms.join(', ')} trên máy này.`
    : e.libreoffice ? 'Chuyển file Office bằng LibreOffice trên máy này.'
      : 'Máy chưa có Microsoft Office hoặc LibreOffice nên chỉ chuyển được ảnh, PDF và văn bản.';
  $('fitRow').hidden = !e.excel;
});
render();
