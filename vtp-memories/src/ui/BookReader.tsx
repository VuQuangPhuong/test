import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BookPage } from '@/core/types';
import { PageView } from './PageView';
import { IconBtn } from './kit';

/**
 * Sách lật trang. Hai trang trên màn hình rộng, một trang trên điện thoại.
 * Chỉ dựng những trang đang nhìn thấy nên sách dày vẫn nhẹ.
 */
export function BookReader({ pages, start = 0, onPage, height }: { pages: BookPage[]; start?: number; onPage?: (i: number) => void; height?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => { const el = box.current!; const o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); o.observe(el); return () => o.disconnect(); }, []);
  const double = size.w > 760 && size.w > size.h * 0.95;
  const pw = Math.floor(double ? Math.min((size.w - 90) / 2, (size.h - 16) * 0.8) : Math.min(size.w - 20, (size.h - 16) * 0.8));
  const ph = pw * 1.25;
  const leaves = double ? pages.length / 2 : pages.length;
  const max = double ? leaves : pages.length - 1;
  const [at, setAt] = useState(() => Math.max(0, start));
  const cur = double ? Math.min(max, Math.ceil(at / 2)) : Math.min(max, at);
  const [turn, setTurn] = useState<{ base: number; dir: 1 | -1 } | null>(null);
  const angle = useMotionValue(0);
  const shade = useTransform(angle, [-180, -90, 0], [0, 0.42, 0]);
  const cast = useTransform(angle, [-180, -90, 0], [0.02, 0.3, 0.02]);
  const slide = useMotionValue(0);

  const go = useCallback((n: number) => { const v = Math.max(0, Math.min(max, n)); setAt(double ? Math.max(0, v * 2 - (v === 0 ? 0 : 1)) : v); }, [double, max]);
  useEffect(() => { onPage?.(double ? Math.min(pages.length - 1, Math.max(0, cur * 2 - 1)) : cur); }, [cur, double, onPage, pages.length]);
  useEffect(() => { if (!turn) void animate(slide, !double ? 0 : cur === 0 ? -pw / 2 : cur === max ? pw / 2 : 0, { duration: 0.6, ease: [0.3, 0.7, 0.2, 1] }); }, [cur, double, max, pw, slide, turn]);

  const finish = useCallback(async (t: { base: number; dir: 1 | -1 }, done: boolean) => {
    const to = done === (t.dir === 1) ? -180 : 0;
    const target = to === -180 ? t.base + 1 : t.base;
    if (double) void animate(slide, target === 0 ? -pw / 2 : target === max ? pw / 2 : 0, { duration: 0.7 });
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    await animate(angle, to, { duration: reduce ? 0 : 0.35 + (Math.abs(angle.get() - to) / 180) * 0.5, ease: [0.35, 0.05, 0.2, 1] });
    go(target); setTurn(null);
  }, [angle, double, go, max, pw, slide]);
  const flip = useCallback((dir: 1 | -1) => {
    if (turn) return;
    const base = dir === 1 ? cur : cur - 1;
    if (base < 0 || base >= max) return;
    angle.set(dir === 1 ? 0 : -180);
    const t = { base, dir };
    setTurn(t); void finish(t, true);
  }, [angle, cur, finish, max, turn]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,textarea,dialog')) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') flip(1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') flip(-1); if (e.key === 'Home') go(0); if (e.key === 'End') go(max); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [flip, go, max]);

  /* Kéo trang theo ngón tay */
  const drag = useRef<{ x: number; y: number; t: { base: number; dir: 1 | -1 } | null; at: number; moved: boolean } | null>(null);
  const down = (e: React.PointerEvent) => { if (turn || (e.target as HTMLElement).closest('button')) return; drag.current = { x: e.clientX, y: e.clientY, t: null, at: performance.now(), moved: false }; };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.t) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
      const dir = dx < 0 ? 1 : -1, base = dir === 1 ? cur : cur - 1;
      if (base < 0 || base >= max) { drag.current = null; return; }
      d.t = { base, dir }; d.moved = true; setTurn(d.t); box.current?.setPointerCapture(e.pointerId);
    }
    const f = Math.min(1, Math.abs(dx) / (pw * (double ? 1.6 : 0.95)));
    const right = d.t.dir === 1 ? dx < 0 : dx > 0;
    angle.set(d.t.dir === 1 ? -180 * (right ? f : 0) : -180 + 180 * (right ? f : 0));
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (d.t) { const prog = d.t.dir === 1 ? -angle.get() / 180 : 1 + angle.get() / 180; void finish(d.t, prog > 0.32 || (performance.now() - d.at < 320 && prog > 0.06)); return; }
    if (Math.abs(e.clientX - d.x) < 8 && Math.abs(e.clientY - d.y) < 8) { const r = box.current!.getBoundingClientRect(); const rel = (e.clientX - r.left) / r.width; if (rel > 0.62) flip(1); else if (rel < 0.38) flip(-1); }
  };

  const base = turn ? turn.base : cur;
  const P = (i: number, side: 'l' | 'r') => {
    const p = pages[i];
    if (!p) return null;
    return <div key={p.id} style={{ position: 'absolute', top: 0, left: double ? (side === 'l' ? 0 : pw) : 0 }}><PageView page={p} width={pw} big={pw > 640} /><Gutter side={side} /></div>;
  };
  // Dựng sẵn các trang kế để lật không bị khựng.
  const near = useMemo(() => (double ? [cur * 2 + 1, cur * 2 + 2, cur * 2 - 2, cur * 2 - 3] : [cur + 1, cur - 1]).filter((i) => pages[i]), [cur, double, pages]);
  const front = double ? pages[base * 2] : pages[base], back = double ? pages[base * 2 + 1] : undefined;
  const thick = Math.min(14, pages.length / 8);

  return (
    <div className="grid gap-3">
      <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { const d = drag.current; drag.current = null; if (d?.t) void finish(d.t, false); }}
        role="group" aria-roledescription="cuốn sách" aria-label={`Trang ${double ? Math.max(1, cur * 2) : cur + 1} trên ${pages.length}`} className="relative grid select-none place-items-center overflow-hidden" style={{ height: height ?? 'min(80dvh, 860px, max(124vw, 380px))', touchAction: 'pan-y', perspective: 2600, cursor: 'grab' }}>
        {pw > 0 && (
          <motion.div style={{ width: double ? pw * 2 : pw, height: ph, position: 'relative', x: slide, transformStyle: 'preserve-3d' }}>
            <div className="shadow-book" style={{ position: 'absolute', top: 0, height: ph, left: double && base === 0 && !turn ? pw : 0, width: double && ((base === 0 && !turn) || (base === max && !turn)) ? pw : '100%' }} />
            {double && <><Edge x={-Math.min(thick, base * 1.2)} w={Math.min(thick, base * 1.2)} h={ph} /><Edge x={pw * 2} w={Math.min(thick, (max - base) * 1.2)} h={ph} /></>}
            {double ? (turn ? <>{P(base * 2 - 1, 'l')}{P(base * 2 + 2, 'r')}</> : <>{P(cur * 2 - 1, 'l')}{P(cur * 2, 'r')}</>) : P(turn ? base + 1 : cur, 'r')}
            {turn && <motion.div aria-hidden style={{ position: 'absolute', top: 0, left: double ? pw : 0, width: pw, height: ph, background: '#1a0f08', opacity: cast }} />}
            {turn && front && (
              <motion.div style={{ position: 'absolute', top: 0, left: double ? pw : 0, width: pw, height: ph, transformOrigin: '0 50%', rotateY: angle, transformStyle: 'preserve-3d', zIndex: 5 }}>
                <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden' }}><PageView page={front} width={pw} big={pw > 640} /><Gutter side="r" /><motion.div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,#2a170b,transparent 70%)', opacity: shade }} /></div>
                <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', background: '#F3EADD' }}>{back && <PageView page={back} width={pw} big={pw > 640} />}<Gutter side="l" /><motion.div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(270deg,#2a170b,transparent 70%)', opacity: shade }} /></div>
              </motion.div>
            )}
          </motion.div>
        )}
        <div aria-hidden style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}>{pw > 0 && near.map((i) => <PageView key={pages[i]!.id} page={pages[i]!} width={pw} big={pw > 640} />)}</div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <IconBtn n="prev" label="Trang trước" onClick={() => flip(-1)} disabled={cur === 0} />
        <input aria-label="Tới trang" type="range" min={0} max={max} value={cur} onChange={(e) => go(Number(e.target.value))} className="w-[min(46vw,340px)]" style={{ accentColor: 'var(--accent)' }} />
        <IconBtn n="next" label="Trang sau" onClick={() => flip(1)} disabled={cur === max} />
      </div>
    </div>
  );
}
const Gutter = ({ side }: { side: 'l' | 'r' }) => <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: side === 'r' ? 'linear-gradient(90deg,rgba(40,22,10,.26),rgba(40,22,10,.05) 3.5%,rgba(255,255,255,.12) 6%,transparent 13%)' : 'linear-gradient(270deg,rgba(40,22,10,.26),rgba(40,22,10,.05) 3.5%,rgba(255,255,255,.12) 6%,transparent 13%)' }} />;
const Edge = ({ x, w, h }: { x: number; w: number; h: number }) => (w > 0.5 ? <div aria-hidden style={{ position: 'absolute', left: x, top: 3, width: w, height: h - 6, background: 'repeating-linear-gradient(90deg,#EFE4D3 0 1px,#D5C3AA 1px 2px)' }} /> : null);
