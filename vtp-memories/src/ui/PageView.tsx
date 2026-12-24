import { type CSSProperties, memo, type ReactNode, useEffect, useState } from 'react';
import type { BookPage, El, PhotoEl, Texture } from '@/core/types';
import { PAGE_H, PAGE_W } from '@/core/types';
import { fontCss } from '@/themes/fonts';
import { stickerSvg } from '@/themes/stickers';
import { frameInset } from '@/themes/kit';
import { useMedia } from './media';

const noise = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .27 0 0 0 0 .2 0 0 0 .34 -.09"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>')}")`;
const kraft = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".04 .7" numOctaves="4"/><feColorMatrix values="0 0 0 0 .3 0 0 0 0 .2 0 0 0 0 .1 0 0 0 .5 -.12"/></filter><rect width="300" height="300" filter="url(#n)"/></svg>')}")`;
export function textureCss(t: Texture): CSSProperties {
  switch (t) {
    case 'paper': return { backgroundImage: noise };
    case 'kraft': return { backgroundImage: `${kraft},${noise}` };
    case 'linen': return { backgroundImage: 'repeating-linear-gradient(0deg,rgba(255,255,255,.05) 0 2px,transparent 2px 4px),repeating-linear-gradient(90deg,rgba(0,0,0,.035) 0 2px,transparent 2px 4px)' };
    case 'grid': return { backgroundImage: 'linear-gradient(rgba(80,110,100,.13) 1px,transparent 1px),linear-gradient(90deg,rgba(80,110,100,.13) 1px,transparent 1px)', backgroundSize: '40px 40px' };
    case 'dots': return { backgroundImage: 'radial-gradient(rgba(120,90,80,.16) 2.2px,transparent 2.4px)', backgroundSize: '40px 40px' };
    case 'lines': return { backgroundImage: 'repeating-linear-gradient(transparent 0 47px,rgba(120,90,70,.12) 47px 48px)' };
    default: return {};
  }
}
const FRAME: Partial<Record<PhotoEl['frame'], CSSProperties>> = {
  mat: { background: '#FFFEFB', boxShadow: '0 3px 12px rgba(60,40,25,.18)' }, polaroid: { background: '#FFFEFA', boxShadow: '0 6px 18px rgba(60,40,25,.24)' },
  film: { background: '#1B1613' }, thin: { boxShadow: '0 0 0 1px rgba(60,40,30,.25)' }, shadow: { boxShadow: '0 10px 28px rgba(40,25,15,.28)' },
  stamp: { background: 'radial-gradient(circle at 10px 10px,transparent 6px,#FFFEFA 6.6px) -10px -10px/20px 20px', filter: 'drop-shadow(0 3px 8px rgba(60,40,25,.25))' },
};
const CLIP: Partial<Record<PhotoEl['frame'], CSSProperties>> = {
  rounded: { borderRadius: 14 }, circle: { borderRadius: '50%' }, arch: { borderRadius: '50% 50% 0 0 / 40% 40% 0 0' },
  torn: { clipPath: 'polygon(0 2%,6% 0,14% 1.6%,24% .3%,38% 2%,52% .4%,66% 1.8%,80% .2%,92% 1.7%,100% .4%,98.8% 14%,100% 30%,98.6% 46%,99.8% 62%,98.4% 80%,99.8% 98%,88% 100%,74% 98.4%,60% 99.8%,44% 98.2%,28% 99.7%,12% 98.4%,.6% 100%,1.4% 82%,.2% 64%,1.5% 46%,0 28%,1.3% 12%)' },
};
export const objPos = (e: PhotoEl): CSSProperties => ({ objectFit: e.fit ?? 'cover', objectPosition: `${e.cx * 100}% ${e.cy * 100}%`, transform: e.zoom !== 1 ? `scale(${e.zoom})` : undefined, transformOrigin: `${e.cx * 100}% ${e.cy * 100}%` });

function Pic({ e, big, empty }: { e: PhotoEl; big: boolean; empty?: boolean }) {
  const url = useMedia(e.photoId, big ? 'fhd' : e.w * e.h > 60000 ? 'preview' : 'thumb');
  const small = useMedia(e.photoId, 'thumb');
  const i = frameInset(e.frame, e.w, e.h);
  const src = url ?? small;
  return (
    <div style={{ position: 'absolute', inset: 0, ...FRAME[e.frame] }}>
      <div style={{ position: 'absolute', left: i.l, top: i.t, right: i.r, bottom: i.b, overflow: 'hidden', background: src ? undefined : 'rgba(120,95,75,.14)', ...CLIP[e.frame] }}>
        {src && <img crossOrigin={src.startsWith("http") ? "anonymous" : undefined} src={src} alt="" draggable={false} decoding="async" style={e.spread ? { ...objPos(e), position: 'absolute', top: 0, left: e.spread === 'left' ? 0 : '-100%', width: '200%', height: '100%', maxWidth: 'none' } : { ...objPos(e), width: '100%', height: '100%', maxWidth: 'none' }} />}
        {!e.photoId && empty && <div className="slot-empty">Thả ảnh vào đây</div>}
      </div>
    </div>
  );
}
export const ElView = memo(function ElView({ e, big, empty }: { e: El; big: boolean; empty?: boolean }) {
  if (e.type === 'photo') return <Pic e={e} big={big} empty={empty} />;
  if (e.type === 'sticker') return <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ display: 'block', overflow: 'visible' }} aria-hidden dangerouslySetInnerHTML={{ __html: stickerSvg(e.name, e.color, e.color2) }} />;
  if (e.type === 'text') return (
    <div lang="vi" style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: e.valign === 'bottom' ? 'flex-end' : e.valign === 'middle' ? 'center' : 'flex-start' }}>
      <div style={{ fontFamily: fontCss(e.font), fontSize: e.size, color: e.color, textAlign: e.align ?? 'left', fontWeight: e.weight ?? 400, fontStyle: e.italic ? 'italic' : 'normal', lineHeight: e.lh ?? 1.45, letterSpacing: e.ls ?? 0, textTransform: e.upper ? 'uppercase' : 'none', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}>{e.text}</div>
    </div>
  );
  if (e.shape === 'line') return <div style={{ width: '100%', height: e.sw ?? 2, background: e.stroke }} />;
  if (e.shape === 'thread') return <svg width="100%" height="100%" style={{ display: 'block', overflow: 'visible' }}><line x1="0" y1="50%" x2="100%" y2="50%" stroke={e.stroke} strokeWidth={e.sw ?? 2.5} strokeDasharray="13 8" strokeLinecap="round" /></svg>;
  if (e.shape === 'tape') return <div style={{ width: '100%', height: '100%', background: e.fill, clipPath: 'polygon(0 0,2.5% 12%,0 25%,2.5% 38%,0 50%,2.5% 62%,0 75%,2.5% 88%,0 100%,100% 100%,97.5% 88%,100% 75%,97.5% 62%,100% 50%,97.5% 38%,100% 25%,97.5% 12%,100% 0)' }} />;
  const fade = e.fill?.startsWith('fade:') ? `linear-gradient(transparent,${e.fill.slice(5)})` : e.fill;
  return <div style={{ width: '100%', height: '100%', background: fade, border: e.stroke ? `${e.sw ?? 1}px solid ${e.stroke}` : undefined, borderRadius: e.shape === 'ellipse' ? '50%' : e.radius }} />;
});

export const elStyle = (e: El): CSSProperties => ({ position: 'absolute', left: e.x, top: e.y, width: e.w, height: e.h, transform: e.rot ? `rotate(${e.rot}deg)` : undefined, opacity: e.opacity ?? 1 });

/** Một trang sách 800×1000, tự co theo chiều rộng. */
export const PageView = memo(function PageView({ page, width, big = false, empty, children, style }: { page: BookPage; width: number; big?: boolean; empty?: boolean; children?: ReactNode; style?: CSSProperties }) {
  const s = width / PAGE_W;
  return (
    <div style={{ width, height: PAGE_H * s, position: 'relative', overflow: 'hidden', flex: 'none', ...style }}>
      <div style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${s})`, transformOrigin: '0 0', position: 'absolute', background: page.bg, overflow: 'hidden' }}>
        {page.texture !== 'none' && <div style={{ position: 'absolute', inset: 0, ...textureCss(page.texture), mixBlendMode: page.texture === 'linen' ? 'normal' : 'multiply' }} />}
        {page.els.map((e) => <div key={e.id} style={elStyle(e)}><ElView e={e} big={big} empty={empty} /></div>)}
        {children}
      </div>
    </div>
  );
});

/** Trang tự đo bề rộng khung chứa. */
export function FitPage({ page, big, className }: { page: BookPage; big?: boolean; className?: string }) {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => { if (!el) return; const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); setW(el.clientWidth); return () => o.disconnect(); }, [el]);
  return <div ref={ref} className={className} style={{ aspectRatio: '4/5' }}>{w > 0 && <PageView page={page} width={w} big={big} />}</div>;
}
