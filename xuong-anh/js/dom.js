// Tiện ích dựng giao diện. Mọi chữ đi qua text node, không ghép HTML từ dữ liệu.
export const $ = id => document.getElementById(id);
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'i') e.append(icon(v));
    else if (k in e && k !== 'list' && k !== 'form') e[k] = v; else e.setAttribute(k, v);
  }
  if (props?.title && !kids.length) e.setAttribute('aria-label', props.title);
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const P = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', folder: 'M3 6h6l2 3h10v10H3z', photos: 'M7 3h14v14H7zM3 7v14h14M8 14l4-4 3 3 2-2 3 3', print: 'M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', left: 'M19 12H5m6-6-6 6 6 6', right: 'M5 12h14m-6-6 6 6-6 6', up: 'M12 19V5m-6 6 6-6 6 6', down: 'M12 5v14m-6-6 6 6 6-6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', minus: 'M5 12h14', plus: 'M12 5v14M5 12h14',
  layout: 'M4 3h16v18H4zM4 15h16', heart: 'M12 20C-2 11 6 1 12 7c6-6 14 4 0 13z', text: 'M5 7V4h14v3M12 4v16M9 20h6', cut: 'M8 8 20 19M8 16 20 5M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', layers: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', off: 'M3 3l18 18M6 7c-3 2-4 5-4 5s4 7 10 7c2 0 4-1 5-2M10 5h2c6 0 10 7 10 7l-2 3',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', open: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7-2', turn: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7', flip: 'M12 3v18M9 7 3 17h6zM15 7l6 10h-6z', center: 'M4 4h16v16H4zM12 8v8M8 12h8', x: 'M6 6l12 12M18 6 6 18', star: 'm12 3 3 6 6 1-4.500 4 1 7-5.500-3-5.500 3 1-7L3 10l6-1z', al: 'M4 6h16M4 12h10M4 18h13', ac: 'M4 6h16M7 12h10M5 18h14', ar: 'M4 6h16M10 12h10M7 18h13'
};
export function icon(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', P[n] || P.star); s.append(p); return s;
}
export function dressButtons() { document.querySelectorAll('[data-i]').forEach(b => { b.prepend(icon(b.dataset.i)); if (b.title) b.setAttribute('aria-label', b.title); }); }

let tt;
export function toast(msg, frac) {
  const t = $('toast'), p = t.lastElementChild; clearTimeout(tt);
  t.hidden = !msg; if (!msg) return;
  t.firstElementChild.textContent = msg; p.hidden = frac == null; if (frac != null) p.value = frac;
  if (frac == null) tt = setTimeout(() => { t.hidden = true; }, 3000 + msg.length * 45);
}
export function dialog(cls, ...kids) {
  const d = $('dlg'); d.className = cls || ''; d.replaceChildren(...kids.flat()); if (!d.open) d.showModal(); return d;
}
export const closeDialog = () => $('dlg').close();
export const ask = (title, text, yes) => new Promise(ok => {
  let r = false;
  const d = dialog('', h('h2', {}, title), h('p', {}, text), h('div', { className: 'row' }, h('button', { onclick: closeDialog }, 'Không'), h('button', { className: 'main', onclick: () => { r = true; closeDialog(); } }, yes)));
  d.addEventListener('close', () => ok(r), { once: true });
});
