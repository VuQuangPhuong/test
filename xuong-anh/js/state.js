// Trạng thái dùng chung, hoàn tác/làm lại và tự lưu.
import { setKV } from './store.js';

export const S = {
  pages: [], cur: 0, sel: null, frame: false,
  set: { size: '10.1x15.1', tpl: 'auto', land: 'page', theme: 'auto', border: true, font: 'Charm', dateFmt: 'dash' }
};
export const page = () => S.pages[S.cur];
export const layer = () => page()?.layers.find(l => l.id === S.sel) || null;

const undoList = [], redoList = [], subs = [];
let last = '', timer;
const snap = () => JSON.stringify({ pages: S.pages, set: S.set, cur: S.cur });
export const onCommit = fn => subs.push(fn);
const emit = why => { subs.forEach(f => f(why)); clearTimeout(timer); timer = setTimeout(save, 500); };
export const save = () => { clearTimeout(timer); return setKV('doc', JSON.parse(snap())).catch(() => {}); };
export function reset() { last = snap(); undoList.length = redoList.length = 0; emit('reset'); }
export function commit() {
  const now = snap(); if (now === last) return;
  undoList.push(last); if (undoList.length > 60) undoList.shift();
  redoList.length = 0; last = now; emit('edit');
}
function go(from, to) {
  if (!from.length) return;
  to.push(last); last = from.pop();
  const d = JSON.parse(last); S.pages = d.pages; S.set = d.set; S.cur = Math.min(d.cur, d.pages.length - 1);
  if (!layer()) S.sel = null;
  emit('undo');
}
export const undo = () => go(undoList, redoList), redo = () => go(redoList, undoList);
export const canUndo = () => undoList.length > 0, canRedo = () => redoList.length > 0;

// Người dùng đã tự chỉnh sticker của trang thì từ đó không tự thay sticker nữa.
export function detach(p) { p.stickers = []; for (const l of p.layers) if (l.auto && l.type === 'image') l.auto = false; }
export const touch = l => { if (l.type === 'image' && l.auto) detach(page()); else if (l.type === 'photo') l.touched = true; else if (l.type === 'text' && !l.role) l.auto = false; };
