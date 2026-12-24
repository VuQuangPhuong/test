import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from 'react';
import { create } from 'zustand';
import { Link } from 'react-router-dom';
import { Icon } from './icons';

export function Btn({ kind = 'line', sm, icon, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'fill' | 'line' | 'ghost' | 'danger'; sm?: boolean; icon?: string }) {
  return <button type="button" {...p} className={`btn btn-${kind} ${sm ? 'btn-sm' : ''} ${className}`}>{icon && <Icon n={icon} size={sm ? 17 : 20} />}{children}</button>;
}
export function LinkBtn({ to, kind = 'line', sm, icon, children, className = '' }: { to: string; kind?: 'fill' | 'line' | 'ghost'; sm?: boolean; icon?: string; children: ReactNode; className?: string }) {
  return <Link to={to} className={`btn btn-${kind} ${sm ? 'btn-sm' : ''} ${className}`}>{icon && <Icon n={icon} size={sm ? 17 : 20} />}{children}</Link>;
}
export function IconBtn({ n, label, fill, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { n: string; label: string; fill?: boolean }) {
  return <button type="button" aria-label={label} title={label} {...p} className={`icon-btn ${className}`}><Icon n={n} fill={fill} /></button>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small className="text-soft text-sm">{hint}</small>}</label>;
}
export function Toggle({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <label htmlFor={id} className="cursor-pointer">{label}{hint && <small className="block text-soft text-sm leading-snug">{hint}</small>}</label>
      <button id={id} type="button" role="switch" aria-checked={on} onClick={() => set(!on)} className="relative h-7 w-12 flex-none rounded-full transition-colors" style={{ background: on ? 'var(--fill)' : 'var(--line)' }}><span className="absolute top-1 h-5 w-5 rounded-full bg-paper transition-all" style={{ left: on ? 24 : 4 }} /></button>
    </div>
  );
}
export function Seg<T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: [T, string][]; label: string }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto noscroll rounded-full border border-line bg-paper p-1">{options.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => set(v)} className={`min-h-10 whitespace-nowrap rounded-full px-4 text-[.95rem] transition-colors ${v === value ? 'bg-fill text-onfill' : 'text-soft hover:text-ink'}`}>{t}</button>)}</div>;
}
export function Sheet({ open, close, title, children, wide, foot }: { open: boolean; close: () => void; title: string; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={`sheet ${wide ? 'wide' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-paper px-6 pb-2 pt-4"><h2 className="text-2xl">{title}</h2><IconBtn n="close" label="Đóng" onClick={close} /></div>
      <div className="px-6 pb-6 pt-2">{children}</div>
      {foot && <div className="sticky bottom-0 flex flex-wrap justify-end gap-3 border-t border-line bg-paper px-6 py-3">{foot}</div>}
    </dialog>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="mx-auto grid max-w-md justify-items-center gap-4 py-20 text-center"><hr className="thread w-24" /><h2 className="text-3xl">{title}</h2>{children && <p className="text-soft">{children}</p>}{action}</div>;
}

interface Ask { title: string; body: string; ok: string; danger?: boolean; done: (v: boolean) => void }
interface UiState { toasts: { id: number; text: string; bad?: boolean; act?: { label: string; run: () => void } }[]; ask: Ask | null }
const useUi = create<UiState>(() => ({ toasts: [], ask: null }));
let tid = 0;
export function toast(text: string, o: { bad?: boolean; act?: { label: string; run: () => void } } = {}) {
  const id = ++tid;
  useUi.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, ...o }] }));
  setTimeout(() => useUi.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), o.act ? 9000 : 5000);
}
export const ask = (title: string, body: string, ok: string, danger = false) => new Promise<boolean>((done) => useUi.setState({ ask: { title, body, ok, danger, done } }));
export function UiHost() {
  const { toasts, ask: a } = useUi();
  const end = (v: boolean) => { a?.done(v); useUi.setState({ ask: null }); };
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 z-[90] grid justify-items-center gap-2 px-4" style={{ bottom: 'calc(var(--nav) + 18px + env(safe-area-inset-bottom))' }} role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="pointer-events-auto flex max-w-lg items-center gap-4 rounded-full px-5 py-3 shadow-lg" style={{ background: t.bad ? '#8E2F25' : '#3A2E27', color: '#FFFDF9' }}><span>{t.text}</span>{t.act && <button className="font-semibold underline underline-offset-4" onClick={() => { t.act!.run(); useUi.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })); }}>{t.act.label}</button>}</div>)}
      </div>
      {a && <Sheet open close={() => end(false)} title={a.title} foot={<><Btn onClick={() => end(false)}>Không, giữ nguyên</Btn><Btn kind={a.danger ? 'danger' : 'fill'} onClick={() => end(true)}>{a.ok}</Btn></>}><p className="pb-2">{a.body}</p></Sheet>}
    </>
  );
}
export const fmtBytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(0, Math.round(n / 1e3))} KB`);
export const nf = (n: number) => n.toLocaleString('vi-VN');
export async function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
export const fileSafe = (s: string) => s.normalize('NFC').replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 90) || 'album';
