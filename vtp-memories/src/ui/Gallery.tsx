import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Photo } from '@/core/types';
import { ratio } from '@/core/types';
import { Img } from './media';
import { Icon } from './icons';

export type Row = { kind: 'head'; key: string; node: ReactNode; h: number } | { kind: 'row'; key: string; items: Photo[]; h: number };

/** Xếp hàng cân lề, giữ nguyên tỷ lệ từng ảnh. */
export function justify(photos: Photo[], width: number, target: number, gap: number, key = ''): Row[] {
  const out: Row[] = [];
  let cur: Photo[] = [], sum = 0;
  const flush = (full: boolean) => { if (!cur.length) return; const h = full ? (width - gap * (cur.length - 1)) / sum : Math.min(target, (width - gap * (cur.length - 1)) / sum); out.push({ kind: 'row', key: key + cur[0]!.id, items: cur, h }); cur = []; sum = 0; };
  for (const p of photos) { cur.push(p); sum += Math.max(0.4, Math.min(3, ratio(p))); if ((width - gap * (cur.length - 1)) / sum <= target) flush(true); }
  flush(false);
  return out;
}
/** Đo bằng callback ref để vẫn đúng khi khung chỉ xuất hiện sau lần vẽ đầu. */
export function useWidth<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null); const [w, set] = useState(0);
  useEffect(() => { if (!el) return; const o = new ResizeObserver(() => set(el.clientWidth)); o.observe(el); set(el.clientWidth); return () => o.disconnect(); }, [el]);
  return [ref, w] as const;
}

export interface GridSel { on: boolean; ids: Set<string>; toggle: (id: string, range?: boolean) => void }
export const VirtualRows = memo(function VirtualRows({ rows, gap = 6, open, sel, dup }: { rows: Row[]; gap?: number; open: (p: Photo) => void; sel?: GridSel; dup?: Set<string> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useEffect(() => { if (ref.current) setTop(ref.current.getBoundingClientRect().top + scrollY); }, [rows.length]);
  const v = useWindowVirtualizer({ count: rows.length, estimateSize: (i) => rows[i]!.h + gap, overscan: 5, scrollMargin: top, getItemKey: (i) => rows[i]!.key });
  useEffect(() => { v.measure(); }, [rows, v]);
  return (
    <div ref={ref} style={{ height: v.getTotalSize(), position: 'relative' }}>
      {v.getVirtualItems().map((it) => {
        const r = rows[it.index]!;
        return (
          <div key={it.key} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: r.h, transform: `translateY(${it.start - top}px)` }}>
            {r.kind === 'head' ? r.node : <div className="flex" style={{ gap, height: r.h }}>{r.items.map((p) => <Tile key={p.id} p={p} h={r.h} open={open} sel={sel} dup={dup?.has(p.id)} />)}</div>}
          </div>
        );
      })}
    </div>
  );
});
function Tile({ p, h, open, sel, dup }: { p: Photo; h: number; open: (p: Photo) => void; sel?: GridSel; dup?: boolean }) {
  const on = sel?.ids.has(p.id);
  return (
    <button type="button" data-photo={p.id} onClick={(e) => (sel?.on ? sel.toggle(p.id, e.shiftKey) : open(p))} aria-pressed={sel?.on ? !!on : undefined} aria-label={p.caption || (p.takenAt ? `Ảnh ngày ${p.takenAt.slice(0, 10)}` : 'Ảnh chưa rõ ngày')}
      className="group relative flex-none overflow-hidden" style={{ width: Math.max(0.4, Math.min(3, ratio(p))) * h, height: h, borderRadius: 'calc(var(--r) * .4)' }}>
      <Img id={p.id} v={h > 300 ? 'preview' : 'thumb'} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]" style={{ objectPosition: `${p.focalX * 100}% ${p.focalY * 100}%`, transform: on ? 'scale(.9)' : undefined }} />
      {p.kind === 'video' && <span className="absolute right-2 top-2 rounded-full bg-black/55 p-1 text-white"><Icon n="play" size={16} fill /></span>}
      {p.favorite && !sel?.on && <span className="absolute bottom-1.5 left-1.5 text-white drop-shadow"><Icon n="heart" size={17} fill /></span>}
      {dup && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 text-xs text-white">Gần giống</span>}
      {sel?.on && <span className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full border-2 border-white ${on ? 'bg-fill text-onfill' : 'bg-black/25'}`}>{on && <Icon n="check" size={16} />}</span>}
    </button>
  );
}
export function Gallery({ photos, open, sel, target }: { photos: Photo[]; open: (p: Photo) => void; sel?: GridSel; target?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const rows = useMemo(() => (w ? justify(photos, w, target ?? (w < 600 ? 150 : 250), 6) : []), [photos, w, target]);
  return <div ref={ref}>{w > 0 && <VirtualRows rows={rows} open={open} sel={sel} />}</div>;
}
export function useSelection(all: Photo[]) {
  const [on, setOn] = useState(false); const [ids, setIds] = useState<Set<string>>(new Set()); const last = useRef<string | null>(null);
  const toggle = (id: string, range?: boolean) => setIds((s) => {
    const n = new Set(s);
    if (range && last.current) { const a = all.findIndex((p) => p.id === last.current), b = all.findIndex((p) => p.id === id); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (all[i]) n.add(all[i]!.id); } else if (n.has(id)) n.delete(id); else n.add(id);
    last.current = id; return n;
  });
  return { on, ids, toggle, start: () => setOn(true), all: () => setIds(new Set(all.map((p) => p.id))), clear: () => { setIds(new Set()); setOn(false); last.current = null; } };
}
