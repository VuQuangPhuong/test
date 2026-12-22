import { $, h, icon, dressButtons, toast, dialog, closeDialog, ask } from './dom.js';
import { S, page, layer, commit, undo, redo, canUndo, canRedo, onCommit, reset, save, detach, touch } from './state.js';
import * as store from './store.js';
import { meta, uid, getBlob, putBlob, dims, loadPreview, getKV, setKV } from './store.js';
import { FONTS, drawPage, photoFit, ensureFonts, forgetFonts } from './render.js';
import { SIZES, TEMPLATES, slots, build, arrange, retemplate, tuneInk, autoLight, pagePhotos, isLand, fmtDate } from './layout.js';
import { THEMES, catalog, loadCatalog, SCENES } from './stickers.js';
import * as ed from './editor.js';
import * as out from './export.js';

const cap = { save: null, ask: null };
const fail = e => { console.error(e); toast(e?.message || 'Có lỗi, bạn thử lại nhé.'); };
const pause = () => new Promise(r => setTimeout(r));
const plain = p => p.tpl && TEMPLATES.some(t => t.id === p.tpl);

/* ---------- Tách nền ---------- */
let worker, jobs = new Map();
async function cutout(blob, opts, tick = () => {}) {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./cutout-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: d }) => { const j = jobs.get(d.id); if (!j) return; if (d.p != null) return j.tick(d.p); jobs.delete(d.id); if (d.error) { console.warn(d.error); worker = null; j.direct(); } else j.ok(d.done); };
      worker.onerror = e => { e.preventDefault?.(); worker = null; const w = [...jobs.values()]; jobs.clear(); w.forEach(j => j.direct()); };
    } catch { worker = null; }
  }
  const direct = async () => (await import('./cutout.js')).cutout(blob, opts, tick);
  if (!worker) return direct();
  return new Promise((ok, no) => { const id = uid(); jobs.set(id, { ok, no, tick, direct: () => direct().then(ok, no) }); worker.postMessage({ id, blob, opts }); });
}
const cutMsg = p => toast(p < 1 ? 'Đang tải bộ tách nền (chỉ lần đầu)' : 'Đang tách nền', p < 1 ? p : null);

/* ---------- Trang ---------- */
async function addPhotos(files) {
  files = [...files].filter(f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|bmp|gif|tiff?)$/i.test(f.name));
  if (!files.length) return toast('Không có file ảnh nào trong phần vừa thả.');
  const ids = [], bad = [];
  for (const [i, f] of files.entries()) {
    toast(`Đang nhận ảnh ${i + 1}/${files.length}`, i / files.length);
    try { ids.push(await store.importFile(f, 'photo')); } catch { bad.push(f.name); }
  }
  ids.sort((a, b) => { const x = meta.get(a), y = meta.get(b); return (x.date || '9').localeCompare(y.date || '9') || x.name.localeCompare(y.name, 'vi', { numeric: true }); });
  const pages = arrange(ids, S.set);
  for (const p of pages) await tuneInk(p);
  if (pages.length) {
    if (S.pages.every(p => p.demo)) S.pages = [];
    S.cur = S.pages.length; S.pages.push(...pages); S.sel = null; commit();
  }
  toast(bad.length ? `Đã nhận ${ids.length} ảnh. Không đọc được: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''}` : `Đã dàn ${ids.length} ảnh thành ${pages.length} trang.`);
}
function needPage() {
  if (page()) return;
  S.pages.push(build('band', { photos: [], size: S.set.size, border: S.set.border, font: S.set.font, theme: 'none', date: '', text: '' })); S.cur = S.pages.length - 1;
}
export function addLayer(l) {
  needPage(); const p = page();
  const n = { id: uid(), x: p.w / 2, y: p.h / 2, ...l }, top = p.layers.findIndex(q => q.name === 'Viền đen' && q.auto);
  top < 0 ? p.layers.push(n) : p.layers.splice(top, 0, n);
  ed.select(n.id); commit(); return n;
}
const addImage = (src, name, f = .34, more) => { needPage(); const d = dims(src), p = page(), q = Math.min(p.w, p.h) * f / Math.max(d.w, d.h); return addLayer({ type: 'image', name, src, w: d.w * q, h: d.h * q, ...more }); };

let keepBg = false;
async function insertFiles(files) {
  for (const f of files) {
    try {
      toast('Đang đọc hình…');
      const orig = await store.importFile(f, 'layer');
      if (keepBg) { addImage(orig, meta.get(orig).name, .5); toast('Đã chèn hình thành layer mới.'); continue; }
      await cutInto(orig, id => addImage(id, meta.get(id).name, .5));
    } catch (e) { fail(e); }
  }
  tab();
}
async function cutInto(orig, use, opts) {
  toast('Đang tách nền…');
  const r = await cutout(await getBlob(orig), opts || { mode: 'auto' }, cutMsg);
  if (r.empty) { toast('Không tìm thấy chủ thể trong hình. Hình được chèn nguyên, bạn mở “Sửa nét tách” để tô tay.'); return use(orig); }
  const m = meta.get(orig), id = await putBlob({ kind: 'cut', name: m.name, blob: r.blob, w: r.w, h: r.h, orig, box: [r.x, r.y, r.fw, r.fh], thumb: await store.makeThumb(r.blob, r.w, r.h) });
  use(id, r);
  toast(r.used === 'none' ? 'Hình đã trong suốt sẵn, chèn thành layer mới.' : 'Đã tách nền thành layer riêng. Nếu còn sót, bấm “Sửa nét tách”.');
}

async function applyTpl(id, all) {
  const n = slots(id), done = [], list = all ? S.pages : S.pages.slice(S.cur);
  let i = 0;
  while (i < list.length) {
    const p = list[i++];
    if (!plain(p) || (!all && done.length)) { done.push(p); continue; }
    const q = { ...p, layers: [...p.layers] };
    while (n > 1 && pagePhotos(q).length < n && i < list.length && plain(list[i])) {
      const e = list[i++]; if (!e.layers) continue;
      q.layers.push(...e.layers.filter(l => l.type === 'photo' || !l.auto));
      const a = q.layers.findIndex(l => l.role === 'caption'), t = e.layers.find(l => l.role === 'caption')?.text;
      if (a >= 0 && t) q.layers[a] = { ...q.layers[a], text: [q.layers[a].text, t].filter(Boolean).join('\n') };
    }
    const r = retemplate(q, id, S.set); for (const x of r) await tuneInk(x);
    done.push(...r);
  }
  S.pages = all ? done : [...S.pages.slice(0, S.cur), ...done]; S.cur = Math.min(S.cur, S.pages.length - 1); S.sel = null; commit();
}
async function restyle() {
  const res = [];
  for (const p of S.pages) { if (!plain(p)) { res.push(p); continue; } const demo = p.demo, r = retemplate(p, p.tpl, S.set); r[0].demo = demo; for (const x of r) await tuneInk(x); res.push(...r); }
  S.pages = res; S.sel = null; commit();
}
function goPage(i) { if (i < 0 || i >= S.pages.length) return; S.cur = i; S.sel = null; ed.draw(); panels(); strip(); save(); $('strip').children[i]?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }

/* ---------- Dải trang ---------- */
const drawn = new WeakMap(); let queue = Promise.resolve();
function strip() {
  const s = $('strip');
  while (s.children.length > S.pages.length) s.lastChild.remove();
  S.pages.forEach((p, i) => {
    let b = s.children[i];
    if (!b) { b = h('button', { onclick: () => goPage([...s.children].indexOf(b)) }, h('canvas')); s.append(b); }
    b.setAttribute('aria-current', i === S.cur); b.setAttribute('aria-label', 'Trang ' + (i + 1));
    const key = JSON.stringify(p), c = b.firstChild;
    if (drawn.get(c) === key) return; drawn.set(c, key);
    queue = queue.then(() => paintThumb(c, p, 168, () => drawn.get(c) === key)).catch(() => {});
  });
  $('pgno').textContent = S.pages.length ? `Trang ${S.cur + 1}/${S.pages.length}` : '';
}
async function paintThumb(c, p, px, still = () => true) {
  if (!still()) return;
  const m = new Map(); await Promise.all(p.layers.filter(l => l.src && !l.hidden).map(async l => m.set(l.src, await loadPreview(l.src).catch(() => null)))); await ensureFonts(p);
  if (!still()) return;
  const k = px / p.h; c.width = Math.round(p.w * k); c.height = px; drawPage(c.getContext('2d'), p, k, { get: id => m.get(id), edit: true });
}

/* ---------- Các ô nhập ---------- */
const field = (label, ctl) => h('label', { className: 'f' }, h('span', {}, label), ctl);
const pickOne = (label, list, val, on) => field(label, h('select', { onchange: e => on(e.target.value) }, list.map(([v, t]) => h('option', { value: v, selected: v === val }, t))));
const check = (label, val, on) => h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: !!val, onchange: e => on(e.target.checked) }), label);
function slide(label, l, key, min, max, step, def, fmt = v => v, set) {
  const o = h('output', {}, fmt(l[key] ?? def));
  return h('label', { className: 'f' }, h('span', {}, label, o), h('input', { type: 'range', min, max, step, value: l[key] ?? def, oninput: e => { const v = +e.target.value; set ? set(v) : l[key] = v; touch(l); o.textContent = fmt(v); ed.draw(); }, onchange: commit, ondblclick: e => { e.target.value = def; e.target.dispatchEvent(new Event('input')); commit(); } }));
}
const tog = (i, title, on, fn) => h('button', { className: 'ic', i, title, 'aria-pressed': String(!!on), onclick: fn });
const btn = (t, fn, more) => h('button', { onclick: fn, ...more }, t);
const change = fn => () => { const l = layer(); if (!l) return; fn(l); touch(l); ed.draw(); commit(); panels(true); };
const colour = (l, key, def, title) => h('input', { type: 'color', title, 'aria-label': title, value: l[key] || def, oninput: e => { l[key] = e.target.value; if (l.type === 'text') styled(l); ed.draw(); }, onchange: commit });
const styled = l => { l.styled = true; delete l.autoInk; };

/* ---------- Bảng trái ---------- */
let stab = 'tpl', cat = '', find = '';
function tab(id = stab) {
  stab = id; document.body.dataset.tab = id;
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id));
  $('left').replaceChildren(...(id === 'lay' ? [] : { tpl: tplTab, stk: stkTab, txt: txtTab, ins: insTab }[id]()));
}
const WISH = ['Gia đình là nơi bình yên nhất', 'Hạnh phúc là được đi cùng nhau', 'Mỗi ngày bên nhau là một ngày đáng nhớ', 'Cảm ơn em đã luôn ở bên anh', 'Chào con yêu, cả nhà chờ con từng ngày', 'Chúc mừng năm mới, cả nhà mạnh khỏe và bình an', 'Chuyến đi đầu tiên của nhà mình', 'Về đích rồi, tự hào quá', 'Chúc mừng sinh nhật, mãi vui và khỏe nhé'];

function tplTab() {
  const p = page(), g = h('div', { className: 'tpls' }), set = (k, fn = restyle) => v => { S.set[k] = v; fn(); };
  for (const t of TEMPLATES) {
    const c = h('canvas'); g.append(h('button', { 'aria-pressed': String(p?.tpl === t.id), onclick: () => { if (!p) return toast('Thêm ảnh trước đã nhé.'); if (!plain(p)) return toast('Trang mở từ PSD giữ nguyên bố cục, không đổi mẫu được.'); applyTpl(t.id, false).catch(fail); } }, c, t.name));
    const src = p && plain(p) ? pagePhotos(p) : [], s = src.length ? Array.from({ length: slots(t.id) }, (_, i) => src[i % src.length]) : [];
    const demo = build(t.id, { photos: s, size: S.set.size, border: true, font: S.set.font, theme: 'love', date: '12-06-2024', text: 'Lời kỷ niệm của nhà mình', land: ['band', 'full', 'white'].includes(t.id) && s[0] && isLand(s[0]) });
    tuneInk(demo).then(() => paintThumb(c, demo, 184)).catch(() => {});
  }
  return [h('h2', {}, 'Kiểu khung cho trang này'), g,
    h('div', { className: 'row' }, btn('Dùng kiểu này cho mọi trang', () => p && plain(p) && applyTpl(p.tpl, true).then(() => toast('Đã đổi mọi trang.')).catch(fail))),
    pickOne('Bộ hình dán của trang này', [['', 'Theo cài đặt chung'], ...Object.entries(THEMES).filter(([k]) => k !== 'auto').map(([k, v]) => [k, v.name])], p?.pick || '', async v => {
      if (!p || !plain(p)) return; const n = { ...p, pick: v || undefined, stickers: undefined }, r = retemplate(n, p.tpl, S.set); for (const x of r) await tuneInk(x); S.pages.splice(S.cur, 1, ...r); S.sel = null; commit(); }),
    h('h2', {}, 'Cài đặt chung cho cả bộ'),
    pickOne('Khổ in', SIZES, S.set.size, set('size')),
    pickOne('Hình dán tự gắn', Object.entries(THEMES).map(([k, v]) => [k, v.name]), S.set.theme, set('theme')),
    pickOne('Font lời ghi', FONTS.map(f => [f.name, f.name]), S.set.font, set('font')),
    pickOne('Kiểu ngày', [['dash', '09-06-2024'], ['slash', '09/06/2024'], ['dot', '09.06.2024']], S.set.dateFmt, set('dateFmt')),
    check('Viền đen mảnh quanh ảnh', S.set.border, set('border')),
    h('h2', {}, 'Khi thêm ảnh mới'),
    pickOne('Khung tự chọn', [['auto', 'Tự đề xuất theo từng ảnh'], ...TEMPLATES.map(t => [t.id, t.name])], S.set.tpl, set('tpl', commit)),
    pickOne('Ảnh ngang thì', [['page', 'In trang ngang'], ['pair', 'Ghép hai ảnh lên một trang dọc'], ['turn', 'Xoay ảnh nằm trong trang dọc']], S.set.land, set('land', commit)),
    h('p', { className: 'note' }, 'Ảnh, chữ và dự án chỉ lưu trong trình duyệt này. Muốn giữ lâu dài hoặc mang sang máy khác, bấm Dự án rồi lưu file.'),
    h('p', { className: 'note' }, 'Vibe Code: Vũ Thế Phương')];
}
const urls = new Map();
const thumbUrl = (id, make) => { if (!urls.has(id)) urls.set(id, URL.createObjectURL(make())); return urls.get(id); };
function stkTab() {
  const mine = [...meta.values()].filter(m => m.kind === 'lib' || m.kind === 'cut').reverse(), cats = ['', 'Kho của tôi', ...new Set([...catalog.values()].map(s => s.cat))];
  const grid = h('div', { className: 'stks' }), norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const cell = (id, name, src, del) => h('div', {}, h('button', { className: 's', title: name, draggable: true, ondragstart: e => e.dataTransfer.setData('text/x-xuong-anh', id), onclick: () => addImage(id, name, .2) }, h('img', { src, alt: '', loading: 'lazy' })), del && h('button', { className: 'ic x', i: 'x', title: 'Xóa khỏi kho: ' + name, onclick: del }));
  const fill = () => {
    const q = norm(find), hit = n => !q || norm(n).includes(q), L = [];
    if (!cat || cat === 'Kho của tôi') for (const m of mine) if (hit(m.name)) L.push(cell(m.id, m.name, m.thumb ? thumbUrl(m.id, () => m.thumb) : '', async () => {
      const used = S.pages.some(p => p.layers.some(l => l.src === m.id));
      if (used) await store.setKind(m.id, 'layer'); else await store.delBlob(m.id);
      tab();
    }));
    if (cat !== 'Kho của tôi') for (const s of catalog.values()) if ((!cat || s.cat === cat) && hit(s.name + ' ' + s.id)) L.push(cell('s:' + s.id, s.name, thumbUrl('s:' + s.id, () => new Blob([s.svg], { type: 'image/svg+xml' }))));
    grid.replaceChildren(...L); if (!L.length) grid.replaceChildren(h('p', { className: 'note', style: 'grid-column:1/-1' }, cat === 'Kho của tôi' ? 'Kho còn trống. Nạp file PNG hoặc cả thư mục sticker, lần sau mở vẫn còn.' : 'Không có hình nào khớp.'));
  };
  const chips = h('div', { className: 'cats' }, cats.map(c => h('button', { 'aria-pressed': String(c === cat), onclick: () => { cat = c; tab(); } }, c || 'Tất cả')));
  fill();
  return [h('h2', {}, 'Bấm để gắn vào trang'), h('div', { className: 'f' }, h('input', { type: 'search', id: 'find', placeholder: 'Tìm: tim, tết, ngựa, chạy…', 'aria-label': 'Tìm hình dán', value: find, oninput: e => { find = e.target.value; fill(); } })),
    chips, h('div', { className: 'row' }, btn('Nạp file sticker', () => $('flib').click()), btn('Nạp cả thư mục', () => $('flibdir').click())), check('Tự xóa nền một màu khi nạp', S.libCut !== false, v => { S.libCut = v; }), grid];
}
async function addLib(files) {
  files = [...files].filter(f => /^image\/(png|jpeg|webp|gif|svg)/.test(f.type)); if (!files.length) return toast('Không thấy file hình nào.');
  let n = 0;
  for (const [i, f] of files.entries()) {
    toast(`Đang nạp ${i + 1}/${files.length}`, i / files.length);
    try {
      const id = await store.importFile(f, 'lib'); n++;
      if (S.libCut !== false && f.type === 'image/jpeg') {
        const r = await cutout(f, { mode: 'light' });
        if (!r.empty && r.used === 'flat') { await putBlob({ kind: 'lib', name: meta.get(id).name, blob: r.blob, w: r.w, h: r.h, thumb: await store.makeThumb(r.blob, r.w, r.h) }); await store.delBlob(id); }
      }
    } catch (e) { console.warn(f.name, e); }
  }
  cat = 'Kho của tôi'; tab('stk'); toast(`Đã nạp ${n} hình vào kho của bạn.`);
}
const textLayer = more => { needPage(); const u = Math.min(page().w, page().h) / 101; return addLayer({ type: 'text', name: 'Chữ', text: 'Gõ chữ ở đây', font: S.set.font, size: 7 * u, w: 70 * u, h: 11 * u, color: '#111111', align: 'center', va: 'middle', lh: 1.16, ...more }); };
function setCaption(t) {
  needPage(); const p = page(), l = layer()?.type === 'text' ? layer() : p.layers.find(q => q.role === 'caption');
  if (l) { l.text = t; ed.select(l.id); commit(); panels(true); } else textLayer({ text: t });
}
function txtTab() {
  const box = h('div', { className: 'wish' });
  const ai = cap.ask && h('div', {}, h('h2', {}, 'Nhờ Claude viết lời'), h('p', { className: 'note' }, 'Gửi bản thu nhỏ của trang này cho Claude để gợi ý ba câu. Ảnh khác không được gửi.'), h('div', { className: 'row' }, h('button', { className: 'main', onclick: e => suggest(e.currentTarget, box) }, 'Gợi ý lời cho trang này')), box);
  return [h('h2', {}, 'Thêm chữ'),
    h('div', { className: 'row' }, btn('Lời ghi', () => textLayer()), btn('Tiêu đề', () => textLayer({ font: 'Lobster', size: 11, color: '#c4102e', outline: .7, outlineColor: '#ffffff', shadow: true, text: 'Gia đình mình', h: 16 }))),
    h('div', { className: 'row' }, btn('Chữ trên ảnh', () => textLayer({ color: '#ffffff', outline: .35, outlineColor: '#111111' })), btn('Ngày chụp', () => textLayer({ text: fmtDate(page()?.date, S.set.dateFmt) || fmtDate(new Date().toLocaleDateString('sv'), S.set.dateFmt), size: 5.5, w: 40, h: 8 }))),
    ai, h('h2', {}, 'Câu viết sẵn'), h('div', { className: 'wish' }, WISH.map(w => btn(w, () => setCaption(w)))),
    h('h2', {}, 'Font của bạn'), h('p', { className: 'note' }, 'Nạp file TTF hoặc OTF một lần, lần sau mở vẫn còn.'), h('div', { className: 'row' }, btn('Nạp font', () => $('ffont').click())),
    h('div', { className: 'row' }, h('input', { type: 'text', id: 'sysfont', placeholder: 'Tên font đã cài trên máy', 'aria-label': 'Tên font đã cài trên máy', style: 'flex:1' }), h('button', { style: 'flex:none', onclick: () => useSysFont($('sysfont').value.trim()) }, 'Dùng'))];
}
async function suggest(b, box) {
  b.disabled = true; b.textContent = 'Claude đang xem ảnh…';
  try {
    const c = document.createElement('canvas'); await paintThumb(c, page(), 900);
    const img = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    const r = await cap.ask.json('Ảnh đính kèm là một trang ảnh kỷ niệm gia đình sắp in 10x15 cm. Hãy viết ba lời ghi tiếng Việt có dấu, ấm áp, tự nhiên, mỗi câu tối đa 60 ký tự, hợp với khung cảnh nhìn thấy. Không đoán tên, quan hệ hay địa danh nếu ảnh không ghi rõ. Không dùng emoji. Chỉ trả về JSON dạng {"loi":["...","...","..."]}.', { images: [img], cache: false });
    const L = (Array.isArray(r?.loi) ? r.loi : []).map(String).slice(0, 3); if (!L.length) throw 0;
    box.replaceChildren(...L.map(t => btn(t, () => setCaption(t))));
  } catch (e) {
    if (['not_granted', 'sampling_disabled', 'images_unavailable', 'not_declared', 'capability_disabled'].includes(e?.code)) { cap.ask = null; tab(); toast('Tính năng gợi ý lời không dùng được ở đây.'); }
    else toast(e?.code === 'rate_limited' ? 'Đang hết lượt hỏi Claude, bạn thử lại sau.' : 'Chưa lấy được gợi ý, bạn bấm lại lần nữa nhé.');
  } finally { b.disabled = false; b.textContent = 'Gợi ý câu khác'; }
}
function insTab() {
  return [h('h2', {}, 'Dán hình từ ngoài vào'),
    h('div', { className: 'paste', tabIndex: 0, role: 'button', onclick: () => $('finsert').click(), onkeydown: e => e.key === 'Enter' && $('finsert').click() }, h('b', {}, 'Bấm Ctrl + V'), 'sau khi copy hình ở web, Zalo hoặc máy tính. Hoặc bấm vào đây để chọn file.'),
    h('div', { className: 'seg' }, h('button', { 'aria-pressed': String(!keepBg), onclick: () => { keepBg = false; tab(); } }, 'Tự tách nền'), h('button', { 'aria-pressed': String(keepBg), onclick: () => { keepBg = true; tab(); } }, 'Giữ nguyên nền')),
    h('p', { className: 'note' }, 'Hình thành một layer riêng: kéo góc để thu nhỏ hoặc phóng to, kéo chấm tròn phía trên để xoay. Hình đã tách được cất trong Hình dán, mục Kho của tôi.'),
    h('p', { className: 'note' }, 'Tách nền chạy ngay trên máy bạn. Lần đầu cần tải khoảng 55 MB.')];
}

/* ---------- Bảng phải ---------- */
let propKey = '';
function panels(force) {
  const p = page(), l = layer(), key = [p?.id, l?.id].join();
  const typing = $('props').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (force || key !== propKey || !typing) { propKey = key; $('props').replaceChildren(...props(p, l)); }
  $('layers').replaceChildren(...(p ? [...p.layers].reverse().map(layerRow) : []));
  $('undo').disabled = !canUndo(); $('redo').disabled = !canRedo(); $('empty').hidden = !!p;
  for (const id of ['pgcopy', 'pgleft', 'pgright', 'pgdel', 'export']) $(id).disabled = !p;
  if ($('pgleft')) { $('pgleft').disabled = S.cur < 1; $('pgright').disabled = S.cur >= S.pages.length - 1; }
}
const label = l => l.type === 'text' ? (l.text || l.hint || 'Chữ').replace(/\s+/g, ' ').slice(0, 40) : l.name || l.type;
let dragId;
function layerRow(l) {
  const r = h('div', { className: `lay${l.id === S.sel ? ' on' : ''}${l.hidden ? ' off' : ''}`, draggable: true, ondragstart: () => { dragId = l.id; }, ondragover: e => { if (dragId) { e.preventDefault(); r.classList.add('to'); } }, ondragleave: () => r.classList.remove('to'),
    ondrop: e => { e.preventDefault(); e.stopPropagation(); const L = page().layers, a = L.findIndex(q => q.id === dragId); if (a < 0 || dragId === l.id) return panels(); const [m] = L.splice(a, 1); L.splice(L.indexOf(l) + 1, 0, m); commit(); }, ondragend: () => { dragId = null; } },
    h('button', { className: 'ic', i: l.hidden ? 'off' : 'eye', title: l.hidden ? 'Hiện layer' : 'Ẩn layer', onclick: () => { l.hidden = !l.hidden; ed.draw(); commit(); } }),
    h('button', { className: 'n', i: { photo: 'photos', image: 'heart', text: 'text' }[l.type] || 'layout', onclick: () => ed.select(l.id) }, h('span', {}, label(l))),
    h('button', { className: 'ic', i: l.locked ? 'lock' : 'open', title: l.locked ? 'Mở khóa' : 'Khóa layer', onclick: () => { l.locked = !l.locked; ed.draw(); commit(); } }));
  return r;
}
function order(d) { const L = page().layers, i = L.indexOf(layer()), j = i + d; if (i < 0 || j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; ed.draw(); commit(); }
function remove() { const l = layer(); if (!l) return; const p = page(); if (l.auto && l.type === 'image') detach(p); p.layers = p.layers.filter(q => q !== l); S.sel = null; ed.draw(); commit(); }
function copyLayer(l = layer(), at = 5) { if (!l) return; addLayer({ ...structuredClone(l), id: uid(), auto: false, role: undefined, x: Math.min(page().w, l.x + at), y: Math.min(page().h, l.y + at) }); }

function props(p, l) {
  if (!p) return [];
  if (!l) return [h('h2', {}, 'Trang này'), h('p', { className: 'note' }, 'Bấm vào ảnh, chữ hoặc hình dán để chỉnh. Kéo ảnh để dời vị trí trong khung, lăn chuột để phóng to.'),
    h('label', { className: 'f' }, h('span', {}, 'Màu nền trang'), h('input', { type: 'color', value: p.bg || '#ffffff', oninput: e => { p.bg = e.target.value; ed.draw(); }, onchange: commit }))];
  const T = [], pct = v => Math.round(v * 100) + '%', hasFilter = 'filter' in CanvasRenderingContext2D.prototype;
  const tint = () => hasFilter ? [slide('Sáng', l, 'bri', .5, 1.6, .01, 1, pct), slide('Tương phản', l, 'con', .5, 1.6, .01, 1, pct), slide('Màu đậm nhạt', l, 'sat', 0, 2, .01, 1, pct), slide('Ấm', l, 'warm', 0, .6, .01, 0, pct)] : [];
  if (l.type === 'text') {
    const dress = (fn) => change(q => { fn(q); styled(q); });
    T.push(h('h2', {}, l.role === 'date' ? 'Ngày' : 'Chữ'),
      h('div', { className: 'f' }, h('textarea', { id: 'ptext', rows: 3, 'aria-label': 'Nội dung chữ', placeholder: l.hint || '', value: l.text || '', oninput: e => { l.text = e.target.value; if (!l.role) l.auto = false; ed.draw(); }, onchange: commit })),
      pickOne('Font', FONTS.some(f => f.name === l.font) ? FONTS.map(f => [f.name, f.name]) : [[l.font, l.font], ...FONTS.map(f => [f.name, f.name])], l.font, v => { l.font = v; styled(l); ed.draw(); commit(); }),
      slide('Cỡ chữ', l, 'size', 2, 40, .1, 6, v => (v * 72 / 25.4).toFixed(0) + ' pt', v => { l.size = v; if (!l.fit) l.h = Math.max(l.h, v * 1.3); }),
      h('div', { className: 'row' }, h('button', { className: 'ic', style: 'font-weight:700', 'aria-pressed': String(!!l.bold), title: 'Chữ đậm', onclick: dress(q => { q.bold = !q.bold; }) }, 'B'), h('button', { className: 'ic', style: 'font-style:italic', 'aria-pressed': String(!!l.italic), title: 'Chữ nghiêng', onclick: dress(q => { q.italic = !q.italic; }) }, 'I'),
        ...[['left', 'al', 'Canh trái'], ['center', 'ac', 'Canh giữa'], ['right', 'ar', 'Canh phải']].map(([a, i, t]) => tog(i, t, (l.align || 'left') === a, change(q => { q.align = a; })))),
      h('div', { className: 'row' }, colour(l, 'color', '#111111', 'Màu chữ'), 'Màu chữ', colour(l, 'outlineColor', '#ffffff', 'Màu viền chữ'), 'Màu viền'),
      slide('Viền chữ', l, 'outline', 0, 2.5, .05, 0, v => v.toFixed(2) + ' mm', v => { l.outline = v; styled(l); }), slide('Giãn dòng', l, 'lh', .8, 2, .02, 1.16),
      check('Đổ bóng', l.shadow, v => { l.shadow = v; styled(l); ed.draw(); commit(); }), check('Tự thu nhỏ cho vừa khung', l.fit, v => { l.fit = v; ed.draw(); commit(); }));
  } else if (l.type === 'photo') {
    const d = l.src && dims(l.src), dpi = d ? Math.round(25.4 / photoFit(l, d).s) : 0;
    T.push(h('h2', {}, 'Ảnh trong khung'), h('div', { className: 'seg' }, h('button', { 'aria-pressed': String(!S.frame), onclick: () => { S.frame = false; panels(true); } }, 'Dời ảnh'), h('button', { 'aria-pressed': String(S.frame), onclick: () => { S.frame = true; panels(true); } }, 'Dời khung')));
    if (d) T.push(slide('Phóng to', l, 'zoom', 1, 5, .01, 1, pct), h('p', { className: dpi < 200 && !dims(l.src).svg ? 'warn' : 'note' }, dpi < 200 ? `Ảnh gốc in ở cỡ này được khoảng ${dpi} dpi, có thể hơi mờ. Nên dùng ảnh gốc từ máy, không qua Zalo.` : `Ảnh gốc ${d.w} × ${d.h} px, in được khoảng ${dpi} dpi. Nét tốt.`),
      h('div', { className: 'row' }, h('button', { className: 'ic', i: 'turn', title: 'Xoay 90 độ', onclick: change(q => { q.turn = ((q.turn || 0) + 1) % 4; }) }), h('button', { className: 'ic', i: 'flip', title: 'Lật ngang', onclick: change(q => { q.flipX = !q.flipX; }) }), btn('Tự cân sáng', async () => { await autoLight(l); l.touched = true; ed.draw(); commit(); panels(true); })), ...tint(),
      h('div', { className: 'row' }, btn('Thay ảnh', () => $('fswap').click()), btn('Tách chủ thể thành layer', () => cutInto(l.src, id => addImage(id, 'Chủ thể', .6), { mode: 'ai' }).catch(fail))));
    else T.push(h('div', { className: 'row' }, h('button', { className: 'main', onclick: () => $('fswap').click() }, 'Chọn ảnh cho khung')));
    T.push(slide('Bo góc', l, 'r', 0, 25, .5, 0, v => v + ' mm'));
  } else if (l.type === 'image') {
    T.push(h('h2', {}, l.name || 'Hình'), slide('Kích thước', l, 'w', 3, p.w * 1.5, .1, 20, v => (v / 10).toFixed(1) + ' cm', v => { l.h *= v / l.w; l.w = v; }));
    if (!l.src.startsWith('s:')) T.push(h('div', { className: 'row' }, btn(meta.get(l.src)?.orig ? 'Sửa nét tách' : 'Tách nền', () => (meta.get(l.src)?.orig ? brush(l) : cutInto(l.src, (id, r) => { if (r) { l.w *= r.w / r.fw; l.h *= r.h / r.fh; } l.src = id; ed.draw(); commit(); panels(true); }, { mode: 'auto' })).catch(fail))));
    T.push(slide('Viền kiểu sticker', l, 'outline', 0, 4, .1, 0, v => v.toFixed(1) + ' mm'), h('div', { className: 'row' }, colour(l, 'outlineColor', '#ffffff', 'Màu viền'), 'Màu viền'), check('Đổ bóng', l.shadow, v => { l.shadow = v; touch(l); ed.draw(); commit(); }), ...(l.src.startsWith('s:') ? [] : tint()));
  } else {
    T.push(h('h2', {}, l.name || 'Khối màu'));
    if (l.fill) T.push(h('div', { className: 'row' }, colour(l, 'fill', '#ffffff', 'Màu nền'), 'Màu nền'));
    if (l.stroke) T.push(h('div', { className: 'row' }, colour(l, 'color', '#000000', 'Màu viền'), 'Màu viền'), slide('Độ dày', l, 'stroke', .1, 6, .1, 1, v => v.toFixed(1) + ' mm'));
    if (l.type === 'rect') T.push(slide('Bo góc', l, 'r', 0, 25, .5, 0, v => v + ' mm'));
  }
  T.push(slide('Xoay', l, 'rot', -180, 180, 1, 0, v => v + '°'), slide('Độ đậm', l, 'op', .05, 1, .01, 1, pct),
    h('div', { className: 'row' }, h('button', { className: 'ic', i: 'copy', title: 'Nhân đôi layer (Ctrl+D)', onclick: () => copyLayer() }), h('button', { className: 'ic', i: 'up', title: 'Đưa lên trên', onclick: () => order(1) }), h('button', { className: 'ic', i: 'down', title: 'Đưa xuống dưới', onclick: () => order(-1) }),
      l.type === 'image' && h('button', { className: 'ic', i: 'flip', title: 'Lật ngang', onclick: change(q => { q.flipX = !q.flipX; }) }), h('button', { className: 'ic', i: 'center', title: 'Đưa vào giữa trang', onclick: change(q => { q.x = p.w / 2; q.y = p.h / 2; }) }), h('button', { className: 'ic', i: 'trash', title: 'Xóa layer (Delete)', onclick: remove })));
  if (S.pages.length > 1 && l.type !== 'photo') T.push(h('div', { className: 'row' }, btn('Chép layer này sang mọi trang', () => {
    for (const q of S.pages) if (q !== p) { const c = { ...structuredClone(l), id: uid(), auto: false, role: undefined, x: l.x * q.w / p.w, y: l.y * q.h / p.h }, i = q.layers.findIndex(z => z.name === 'Viền đen' && z.auto); i < 0 ? q.layers.push(c) : q.layers.splice(i, 0, c); }
    commit(); toast('Đã chép sang mọi trang.');
  })));
  return T;
}

/* ---------- Sửa nét tách ---------- */
async function brush(l) {
  const m = meta.get(l.src), src = await store.loadFull(m.orig), [bx, by, fw, fh] = m.box;
  if (!src) throw new Error('Không còn hình gốc để sửa.');
  const cv = () => { const c = document.createElement('canvas'); c.width = fw; c.height = fh; return c; };
  const orig = cv(), mask = cv(), view = cv(), mg = mask.getContext('2d'), vg = view.getContext('2d'); orig.getContext('2d').drawImage(src, 0, 0, fw, fh);
  const cur = await store.loadFull(l.src); mg.drawImage(cur, bx, by);
  let size = Math.max(fw, fh) / 22, erase = true, hist = [];
  const show = () => { vg.clearRect(0, 0, fw, fh); vg.globalAlpha = 1; vg.drawImage(mask, 0, 0); vg.globalCompositeOperation = 'source-in'; vg.drawImage(orig, 0, 0); vg.globalCompositeOperation = 'destination-over'; vg.globalAlpha = .22; vg.drawImage(orig, 0, 0); vg.globalAlpha = 1; vg.globalCompositeOperation = 'source-over'; };
  const keep = () => { const c = cv(); c.getContext('2d').drawImage(mask, 0, 0); hist.push(c); if (hist.length > 8) hist.shift(); };
  let prev = null; const at = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) * fw / r.width, (e.clientY - r.top) * fh / r.height]; };
  const dab = p => { mg.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; mg.strokeStyle = '#000'; mg.lineWidth = size; mg.lineCap = 'round'; mg.beginPath(); mg.moveTo(...(prev || p)); mg.lineTo(p[0] + .01, p[1]); mg.stroke(); mg.globalCompositeOperation = 'source-over'; prev = p; show(); };
  view.onpointerdown = e => { view.setPointerCapture(e.pointerId); keep(); prev = null; dab(at(e)); }; view.onpointermove = e => prev && dab(at(e)); view.onpointerup = view.onpointercancel = () => { prev = null; };
  const redo = async opts => {
    toast('Đang tách lại…'); const r = await cutout(await getBlob(m.orig), opts, cutMsg); if (r.empty) return toast('Cách này không tìm thấy chủ thể.');
    keep(); mg.clearRect(0, 0, fw, fh); const b = await createImageBitmap(r.blob); mg.drawImage(b, r.x * fw / r.fw, r.y * fh / r.fh, r.w * fw / r.fw, r.h * fh / r.fh); show(); toast('Đã tách lại.');
  };
  const seg = h('div', { className: 'seg' }), modes = () => seg.replaceChildren(h('button', { 'aria-pressed': String(erase), onclick: () => { erase = true; modes(); } }, 'Xóa phần thừa'), h('button', { 'aria-pressed': String(!erase), onclick: () => { erase = false; modes(); } }, 'Khôi phục'));
  modes(); show();
  const o = { size };
  dialog('wide', h('h2', {}, 'Sửa nét tách'), h('div', { id: 'brush' }, view), seg,
    h('label', { className: 'f' }, h('span', {}, 'Cỡ cọ'), h('input', { type: 'range', min: Math.max(2, fw / 200), max: Math.max(fw, fh) / 4, step: 1, value: o.size, oninput: e => { size = +e.target.value; } })),
    h('div', { className: 'row' }, btn('Lùi một nét', () => { const c = hist.pop(); if (c) { mg.clearRect(0, 0, fw, fh); mg.drawImage(c, 0, 0); show(); } }), btn('Tách lại theo người, vật', () => redo({ mode: 'ai' }).catch(fail)), btn('Tách lại theo nền một màu', () => redo({ mode: 'flat', tol: 26 }).catch(fail))),
    h('div', { className: 'row' }, btn('Hủy', closeDialog), h('button', { className: 'main', onclick: async () => {
      vg.clearRect(0, 0, fw, fh); vg.drawImage(mask, 0, 0); vg.globalCompositeOperation = 'source-in'; vg.drawImage(orig, 0, 0); vg.globalCompositeOperation = 'source-over';
      const d = vg.getImageData(0, 0, fw, fh).data; let x0 = fw, y0 = fh, x1 = -1, y1 = -1;
      for (let y = 0, i = 3; y < fh; y++) for (let x = 0; x < fw; x++, i += 4) if (d[i] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) { show(); return toast('Hình đang trống, bạn khôi phục lại một phần nhé.'); }
      const w = x1 - x0 + 1, hh = y1 - y0 + 1, c = document.createElement('canvas'); c.width = w; c.height = hh; c.getContext('2d').drawImage(view, -x0, -y0);
      const blob = await new Promise(r => c.toBlob(r, 'image/png')), id = await putBlob({ kind: 'cut', name: m.name, blob, w, h: hh, orig: m.orig, box: [x0, y0, fw, fh], thumb: await store.makeThumb(blob, w, hh) });
      const q = l.w / m.w, dx = (x0 + w / 2 - bx - m.w / 2) * q * (l.flipX ? -1 : 1), dy = (y0 + hh / 2 - by - m.h / 2) * q, a = (l.rot || 0) * Math.PI / 180;
      await store.setKind(l.src, 'layer');
      l.src = id; l.w = w * q; l.h = hh * q; l.x += dx * Math.cos(a) - dy * Math.sin(a); l.y += dx * Math.sin(a) + dy * Math.cos(a);
      closeDialog(); ed.draw(); commit(); panels(true);
    } }, 'Xong')));
}

/* ---------- Font ---------- */
function psName(buf) {
  try {
    const v = new DataView(buf); let o = 0; for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + i * 16) === 0x6e616d65) o = v.getUint32(20 + i * 16);
    const n = {}, s = o + v.getUint16(o + 4); if (!o) return n;
    for (let i = 0; i < v.getUint16(o + 2); i++) { const r = o + 6 + i * 12, id = v.getUint16(r + 6); if (![1, 4, 6].includes(id)) continue; const b = new Uint8Array(buf, s + v.getUint16(r + 10), v.getUint16(r + 8)); n[id] ||= new TextDecoder(v.getUint16(r) === 1 ? 'latin1' : 'utf-16be').decode(b); }
    return n;
  } catch { return {}; }
}
async function loadFont(m) {
  const buf = await (await getBlob(m.id)).arrayBuffer();
  document.fonts.add(await new FontFace(m.name, buf).load()); if (!FONTS.some(f => f.name === m.name)) FONTS.unshift({ name: m.name, ps: m.ps });
}
async function addFonts(files) {
  let n = 0, name;
  for (const f of files) try {
    const N = psName(await f.arrayBuffer()); name = (N[4] || f.name.replace(/\.[^.]+$/, '')).replace(/["\\\0]/g, '');
    if (FONTS.some(q => q.name === name)) { n++; continue; }
    const id = await putBlob({ kind: 'font', name, ps: N[6], blob: f }); await loadFont(meta.get(id)).catch(async e => { await store.delBlob(id); throw e; }); n++;
  } catch (e) { console.warn(f.name, e); }
  forgetFonts(); fontInto(n && name); toast(n ? `Đã nạp ${n} font.` : 'Font này không đọc được.');
}
function fontInto(name) { if (!name) return; const l = layer(); if (l?.type === 'text') { l.font = name; styled(l); commit(); } ed.draw(); panels(true); tab(); }
async function useSysFont(name) {
  if (!name) return; name = name.replace(/["\\]/g, '');
  const g = document.createElement('canvas').getContext('2d'), w = f => { g.font = `40px ${f}`; return g.measureText('Kỷ niệm gia đình Mmgw 09').width; };
  if (['serif', 'monospace'].every(f => w(`"${name}", ${f}`) === w(f))) return toast(`Máy này chưa cài font “${name}”.`);
  if (!FONTS.some(f => f.name === name)) { FONTS.unshift({ name }); setKV('sysfonts', [...await getKV('sysfonts') || [], name]); }
  fontInto(name); toast(`Đã thêm font ${name}.`);
}

/* ---------- Xuất và dự án ---------- */
async function offer(name, blob) {
  if (cap.save) return cap.save.save({ filename: name, data: blob });
  if (window.claude?.use && self !== top) throw new Error('Chưa lưu được file ở đây. Bạn mở trang này trên claude.ai rồi thử lại.');
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const mb = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
const fileRow = f => h('div', { className: 'row' }, h('span', { style: 'flex:1;overflow-wrap:anywhere' }, `${f.name} (${mb(f.blob.size)})`), h('button', { className: 'main', style: 'flex:none', onclick: () => offer(f.name, f.blob).then(() => toast('Đã lưu ' + f.name)).catch(e => { if (e?.code !== 'declined') toast(e?.message && !e.code ? e.message : 'Chưa lưu được, bạn bấm lại nhé.'); }) }, 'Lưu file'));
const exp = { all: true, type: 'jpg', dpi: 600, name: 'ky-niem' };
function exportDialog() {
  const more = S.pages.length > 1, seg = (key, list) => h('div', { className: 'seg' }, list.map(([v, t]) => h('button', { 'aria-pressed': String(exp[key] === v), onclick: () => { exp[key] = v; exportDialog(); } }, t)));
  const [w, hh] = out.pxSize(page(), exp.dpi), low = S.pages.flatMap((p, i) => p.layers.some(l => l.type === 'photo' && l.src && dims(l.src) && 25.4 / photoFit(l, dims(l.src)).s < 200) ? [i + 1] : []);
  dialog('', h('h2', {}, 'Xuất file in'), more && seg('all', [[true, `Cả bộ, ${S.pages.length} trang`], [false, `Chỉ trang ${S.cur + 1}`]]), seg('type', [['jpg', 'JPG để in'], ['png', 'PNG'], ['psd', 'PSD nhiều layer']]), seg('dpi', [[600, '600 dpi, nét nhất'], [300, '300 dpi, file nhẹ']]),
    field('Tên file', h('input', { type: 'text', id: 'expname', value: exp.name, oninput: e => { exp.name = e.target.value; } })),
    h('p', { className: 'note' }, `Mỗi trang ${w} × ${hh} px, khổ ${(page().w / 10).toFixed(1)} × ${(page().h / 10).toFixed(1)} cm.` + (exp.type === 'jpg' ? ' JPG lưu ở chất lượng cao nhất.' : exp.type === 'psd' ? ' Mỗi khối chữ có thêm một layer ẩn “Sửa chữ” để gõ lại trong Photoshop; máy cần có cùng font.' : '')),
    low.length > 0 && h('p', { className: 'warn' }, `Ảnh gốc hơi nhỏ, có thể mờ khi in: trang ${low.slice(0, 12).join(', ')}${low.length > 12 ? '…' : ''}.`),
    h('div', { className: 'row' }, btn('Đóng', closeDialog), h('button', { className: 'main', id: 'expgo', onclick: () => runExport().catch(e => { toast(''); fail(e); }) }, 'Tạo file')));
}
async function runExport() {
  $('expgo').disabled = true;
  const list = exp.all ? S.pages : [page()], base = (exp.name.trim() || 'ky-niem').replace(/[\\/:*?"<>|]/g, '-'), files = [], ready = []; let sum = 0;
  const flush = async last => { if (!files.length) return; if (list.length === 1) ready.push(files[0]); else ready.push({ name: ready.length || !last ? `${base}-phan-${ready.length + 1}.zip` : base + '.zip', blob: await out.zip(files) }); files.length = 0; sum = 0; };
  for (const [i, p] of list.entries()) {
    toast(`Đang tạo trang ${i + 1}/${list.length}`, i / list.length); await pause();
    const blob = exp.type === 'psd' ? await out.psd(p, exp.dpi) : await out.raster(p, exp.dpi, exp.type === 'png' ? 'image/png' : 'image/jpeg');
    files.push({ name: `${base}${list.length > 1 ? '-' + String(i + 1).padStart(2, '0') : ''}.${exp.type}`, blob }); sum += blob.size;
    if (sum > 4e8 && i < list.length - 1) await flush(false);
  }
  await flush(true); toast('');
  dialog('', h('h2', {}, ready.length > 1 ? `Xong, ${ready.length} file` : 'File đã sẵn sàng'), ...ready.map(fileRow), h('p', { className: 'note' }, 'Khi đưa đi in, dặn tiệm in đúng khổ, không tự cắt hoặc chỉnh màu.'), h('div', { className: 'row' }, btn('Đóng', closeDialog)));
}
function projectDialog() {
  dialog('', h('h2', {}, 'Dự án'), h('p', { className: 'note' }, 'File dự án chứa ảnh gốc và mọi layer, mở lại sửa tiếp ở máy nào cũng được.'),
    h('div', { className: 'row' }, h('button', { className: 'main', disabled: !S.pages.length, onclick: async () => { try { toast('Đang gói dự án…', .5); const blob = await out.saveProject({ pages: S.pages, set: S.set }); toast(''); dialog('', h('h2', {}, 'Dự án đã gói xong'), fileRow({ name: `xuong-anh-${new Date().toLocaleDateString('sv')}.zip`, blob }), h('div', { className: 'row' }, btn('Đóng', closeDialog))); } catch (e) { fail(e); } } }, 'Lưu dự án')),
    h('div', { className: 'row' }, btn('Mở dự án hoặc file PSD', () => $('fproj').click())), h('div', { className: 'row' }, btn('Xóa hết trang, làm bộ mới', async () => { if (await ask('Làm bộ mới?', 'Mọi trang đang có sẽ được bỏ ra. Bạn vẫn bấm Hoàn tác được nếu chưa tắt trang.', 'Làm bộ mới')) { S.pages = []; S.cur = 0; S.sel = null; ed.draw(); commit(); } })),
    h('div', { className: 'row' }, btn('Đóng', closeDialog)));
}
async function openFile(f) {
  toast('Đang mở…');
  if (/\.psd$/i.test(f.name)) { const p = await out.readPsd(f); p.id = uid(); p.layers.forEach(l => { l.id = uid(); }); if (S.pages.every(q => q.demo)) S.pages = []; S.pages.push(p); S.cur = S.pages.length - 1; }
  else { const d = await out.openProject(f); S.pages = d.pages; Object.assign(S.set, d.set); S.cur = 0; }
  S.sel = null; closeDialog(); ed.draw(); commit(); tab(); toast(`Đã mở ${f.name}.`);
}

/* ---------- Phím tắt, dán, kéo thả ---------- */
const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !/range|checkbox/.test(e.target.type);
let clip = null;
addEventListener('keydown', e => {
  if ($('dlg').open || typing(e)) return;
  const c = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), l = layer(), no = () => e.preventDefault();
  if (c && key === 'z') { no(); e.shiftKey ? redo() : undo(); } else if (c && key === 'y') { no(); redo(); } else if (c && key === 'd') { no(); copyLayer(); }
  else if (key === 'delete' || key === 'backspace') { if (l) { no(); remove(); } } else if (key === 'escape') ed.select(null);
  else if (key === 'pagedown') { no(); goPage(S.cur + 1); } else if (key === 'pageup') { no(); goPage(S.cur - 1); }
  else if (l && !l.locked && key.startsWith('arrow') && e.target.type !== 'range') { no(); const s = e.shiftKey ? 5 : .5; l.x += key === 'arrowleft' ? -s : key === 'arrowright' ? s : 0; l.y += key === 'arrowup' ? -s : key === 'arrowdown' ? s : 0; touch(l); ed.draw(); commit(); }
});
for (const ev of ['copy', 'cut']) addEventListener(ev, e => { const l = layer(); if (!l || $('dlg').open || typing(e) || String(getSelection())) return; clip = structuredClone(l); e.clipboardData.setData('text/plain', 'xuong-anh-layer'); e.preventDefault(); if (ev === 'cut') remove(); else toast('Đã chép layer. Mở trang khác rồi Ctrl + V để dán.'); });
addEventListener('paste', e => {
  if ($('dlg').open) return;
  const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/')); if (files.length) { e.preventDefault(); tab('ins'); insertFiles(files); return; }
  if (typing(e)) return; const t = e.clipboardData.getData('text/plain');
  if (clip && t === 'xuong-anh-layer') { e.preventDefault(); copyLayer(clip); } else if (t.trim()) { e.preventDefault(); textLayer({ text: t.trim().slice(0, 2000), fit: true, h: 24 }); }
});
const isFiles = e => e.dataTransfer?.types.includes('Files'); let zone;
addEventListener('dragenter', e => { if (isFiles(e) && !$('dlg').open) { $('drop').hidden = false; e.preventDefault(); } });
addEventListener('dragover', e => { if (isFiles(e) || e.dataTransfer?.types.includes('text/x-xuong-anh')) e.preventDefault(); if ($('drop').hidden) return; zone = e.target.dataset?.drop; for (const d of $('drop').children) d.classList.toggle('on', d.dataset.drop === zone); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
addEventListener('drop', e => {
  const s = e.dataTransfer?.getData('text/x-xuong-anh'); if (s) { e.preventDefault(); if ($('stage').contains(e.target)) { const l = addImage(s, s.startsWith('s:') ? catalog.get(s.slice(2)).name : meta.get(s).name, .2), r = $('base').getBoundingClientRect(); l.x = (e.clientX - r.left) / r.width * page().w; l.y = (e.clientY - r.top) / r.height * page().h; ed.draw(); commit(); } return; }
  if (!isFiles(e)) return; e.preventDefault(); $('drop').hidden = true; const f = [...e.dataTransfer.files], x = f.find(q => /\.(psd|zip)$/i.test(q.name));
  if (x) openFile(x).catch(fail); else if (zone === 'insert') insertFiles(f); else if (zone === 'swap') swap(f[0]).catch(fail); else addPhotos(f).catch(fail);
});
async function swap(f) {
  if (!f) return; needPage(); const p = page(), l = layer()?.type === 'photo' ? layer() : p.layers.find(q => q.type === 'photo' && !q.src) || p.layers.find(q => q.type === 'photo');
  if (!l) return toast('Trang này không có khung ảnh.');
  toast('Đang nhận ảnh…'); const id = await store.importFile(f, 'photo'); Object.assign(l, { src: id, zoom: 1, px: 0, py: 0, turn: 0, bri: 1, con: 1, sat: 1, warm: 0, flipX: false });
  delete p.demo; const d = p.layers.find(q => q.role === 'date'); if (d && !d.text && meta.get(id).date) { p.date = meta.get(id).date; d.text = fmtDate(p.date, S.set.dateFmt); }
  await tuneInk(p); ed.draw(); commit(); panels(true); toast('Đã thay ảnh.');
}

/* ---------- Khởi động ---------- */
function wire() {
  dressButtons();
  const on = (id, fn) => $(id).addEventListener('click', fn), file = (id, fn) => $(id).addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) Promise.resolve(fn(f)).catch(fail); });
  on('undo', undo); on('redo', redo); on('add', () => $('fphotos').click()); on('export', exportDialog); on('project', projectDialog);
  on('zin', () => ed.setZoom(ed.getZoom() * 1.25)); on('zout', () => ed.setZoom(ed.getZoom() / 1.25)); on('zoomv', () => ed.setZoom(1));
  on('pgcopy', () => { const c = structuredClone(page()); c.id = uid(); c.layers.forEach(l => { l.id = uid(); }); S.pages.splice(S.cur + 1, 0, c); S.cur++; S.sel = null; commit(); });
  const swapPg = d => { const j = S.cur + d; [S.pages[S.cur], S.pages[j]] = [S.pages[j], S.pages[S.cur]]; S.cur = j; commit(); };
  on('pgleft', () => swapPg(-1)); on('pgright', () => swapPg(1));
  on('pgdel', () => { S.pages.splice(S.cur, 1); S.cur = Math.max(0, Math.min(S.cur, S.pages.length - 1)); S.sel = null; commit(); toast('Đã xóa trang. Bấm Hoàn tác nếu lỡ tay.'); });
  file('fphotos', addPhotos); file('finsert', insertFiles); file('fswap', f => swap(f[0])); file('flib', addLib); file('flibdir', addLib); file('ffont', addFonts); file('fproj', f => openFile(f[0]));
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => tab(b.dataset.tab)));
  ed.init({ select: focus => { panels(true); if (focus) { if (innerWidth <= 900) tab('lay'); const t = $('ptext'); t?.focus(); t?.select(); } } });
  store.onImage(ed.draw);
  onCommit(why => { const p = page(); if (why === 'edit' && p?.demo) delete p.demo; ed.draw(); strip(); panels(why === 'undo'); if (stab === 'tpl') { clearTimeout(tplT); tplT = setTimeout(() => stab === 'tpl' && !$('left').contains(document.activeElement?.closest?.('select')) && tab(), 250); } });
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => document.hidden && save());
}
let tplT;
async function demo() {
  const set = ['2024-06-09', '2026-02-17'], text = ['Chuyến đi đầu tiên của nhà mình', 'Tết sum vầy, bình an bên nhau'], pick = ['travel', 'tet'];
  for (const [i, s] of SCENES.entries()) {
    const id = await putBlob({ kind: 'photo', name: s.name, blob: new Blob([s.svg], { type: 'image/svg+xml' }), w: s.w, h: s.h, date: set[i] });
    const p = build(i ? 'full' : 'band', { photos: [id], size: S.set.size, border: true, font: S.set.font, theme: pick[i], date: fmtDate(set[i], 'dash'), dateIso: set[i], text: text[i] });
    await tuneInk(p); p.demo = true; p.pick = pick[i]; S.pages.push(p);
  }
  toast('Hai trang có sẵn là tranh vẽ minh họa, sẽ tự biến mất khi bạn thêm ảnh.');
}
async function boot() {
  wire(); tab('tpl');
  const ok = await store.open(); await loadCatalog().catch(() => toast('Chưa tải được bộ hình dán đầy đủ.'));
  for (const m of meta.values()) if (m.kind === 'font') await loadFont(m).catch(() => {});
  for (const n of await getKV('sysfonts') || []) if (!FONTS.some(f => f.name === n)) FONTS.unshift({ name: n });
  const d = await getKV('doc');
  if (d) {
    S.pages = d.pages; Object.assign(S.set, d.set); S.cur = Math.max(0, Math.min(d.cur, d.pages.length - 1));
    const used = new Set(S.pages.flatMap(p => p.layers.map(l => l.src)));       // dọn ảnh không còn trang nào dùng
    for (const m of meta.values()) if (used.has(m.id) || m.kind === 'cut') used.add(m.orig);
    for (const m of [...meta.values()]) if (/photo|layer/.test(m.kind) && !used.has(m.id)) store.delBlob(m.id).catch(() => {});
  } else await demo().catch(fail);
  reset(); tab();
  if (!ok) toast('Trình duyệt không cho lưu tạm. Nhớ lưu dự án trước khi đóng trang.');
  window.claude?.use?.('downloads').then(d => { cap.save = d; });
  window.claude?.use?.('sample').then(async s => { if (s && (await s.limits().catch(() => null))?.images) { cap.ask = s; if (stab === 'txt') tab(); } });
}
boot().catch(fail);
