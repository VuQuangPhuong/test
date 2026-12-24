import { AnimatePresence, motion, type Variants } from 'motion/react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { buildSlides, CINE_DEFAULT, type CineItem, type CineOpts, type Fx, type PortraitMode, type Slide, totalSec } from '@/core/playlist';
import { ratio } from '@/core/types';
import { fmtDate } from '@/core/dates';
import { Btn, Field, IconBtn, Sheet, Toggle } from '@/ui/kit';
import { MediaCtx, useMedia } from '@/ui/media';

const KEY = 'vtp.cinema';
export const loadOpts = (): CineOpts => { try { return { ...CINE_DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return CINE_DEFAULT; } };
export interface CineCmd { t: 'next' | 'prev' | 'toggle' | 'play' | 'pause' | 'exit' | 'opts'; opts?: Partial<CineOpts> }

const V: Record<Fx, Variants> = {
  fade: { in: { opacity: 0 }, on: { opacity: 1, transition: { delay: 0.55, duration: 0.8 } }, out: { opacity: 0, transition: { duration: 0.6 } } },
  crossfade: { in: { opacity: 0 }, on: { opacity: 1, transition: { duration: 1.4 } }, out: { opacity: 0, transition: { duration: 1.4 } } },
  slide: { in: { x: '100%' }, on: { x: 0, transition: { duration: 0.9, ease: [0.6, 0, 0.2, 1] } }, out: { x: '-100%', transition: { duration: 0.9, ease: [0.6, 0, 0.2, 1] } } },
  zoom: { in: { opacity: 0, scale: 0.94 }, on: { opacity: 1, scale: 1, transition: { duration: 1.1 } }, out: { opacity: 0, scale: 1.05, transition: { duration: 0.9 } } },
  kenburns: { in: { opacity: 0 }, on: { opacity: 1, transition: { duration: 1.6 } }, out: { opacity: 0, transition: { duration: 1.6 } } },
  film: { in: { opacity: 0, y: '4%' }, on: { opacity: 1, y: 0, transition: { duration: 0.35 } }, out: { opacity: 0, transition: { duration: 0.18 } } },
  page: { in: { zIndex: 0 }, on: { zIndex: 1, rotateY: 0 }, out: { rotateY: -112, opacity: [1, 1, 0], zIndex: 2, transition: { duration: 1.15, ease: [0.4, 0, 0.3, 1] } } },
};

function Pic({ it, o, i, n, playing }: { it: CineItem; o: CineOpts; i: number; n: number; playing: boolean }) {
  const p = it.photo, url = useMedia(p.id, innerWidth * devicePixelRatio > 2000 ? 'uhd' : 'fhd'), small = useMedia(p.id, 'thumb');
  const video = useMedia(p.kind === 'video' ? p.id : null, 'original');
  const box = innerWidth / n / innerHeight, crop = Math.min(ratio(p) / box, box / ratio(p));
  // Lấp đầy màn hình chỉ khi phần bị cắt rất nhỏ; còn lại luôn thấy trọn ảnh.
  const cover = n === 1 && crop > 0.84;
  const bg = o.portrait === 'cream' ? '#F5EDE3' : '#000';
  return (
    <div className="relative h-full flex-1 overflow-hidden" style={{ background: bg }}>
      {!cover && o.portrait !== 'black' && o.portrait !== 'cream' && small && <img src={small} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'blur(38px) brightness(.55) saturate(1.1)', transform: 'scale(1.18)' }} />}
      {video ? <video src={video} autoPlay={playing} muted playsInline className="absolute inset-0 h-full w-full object-contain" /> : (url ?? small) && (
        <img src={url ?? small!} alt="" className="absolute inset-0 h-full w-full" style={{ objectFit: cover ? 'cover' : 'contain', objectPosition: cover ? `${p.focalX * 100}% ${p.focalY * 100}%` : 'center', padding: o.portrait === 'cream' && !cover ? '3.5vh' : 0, transformOrigin: `${p.focalX * 100}% ${p.focalY * 100}%`, filter: o.portrait === 'cream' && !cover ? 'drop-shadow(0 12px 30px rgba(70,45,25,.35))' : undefined,
          animation: o.fx === 'kenburns' && cover ? `kb${1 + (i % 2)} ${o.sec + 3}s linear both` : o.fx === 'zoom' || o.fx === 'kenburns' ? `zoomy ${o.sec + 3}s linear both` : undefined, animationPlayState: playing ? 'running' : 'paused' }} />
      )}
    </div>
  );
}

export function Cinema({ items, exit, age, guest, onReady, title }: { items: CineItem[]; exit: () => void; age?: (p: CineItem['photo']) => string; guest?: boolean; title?: string; onReady?: (f: (c: CineCmd) => void) => void }) {
  const [o, setO] = useState(loadOpts);
  const [wide, setWide] = useState(innerWidth > innerHeight);
  const slides = useMemo<Slide[]>(() => buildSlides(items, o, wide), [items, o, wide]);
  const [i, setI] = useState(0), [playing, setPlaying] = useState(true), [ui, setUi] = useState(true), [sheet, setSheet] = useState(false), [ended, setEnded] = useState(false);
  const root = useRef<HTMLDivElement>(null), hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  const get = useContext(MediaCtx);
  const idx = Math.min(i, Math.max(0, slides.length - 1)), s = slides[idx];

  const save = (p: Partial<CineOpts>) => setO((x) => { const n = { ...x, ...p }; localStorage.setItem(KEY, JSON.stringify(n)); return n; });
  const step = useCallback((d: 1 | -1) => { setEnded(false); setI((x) => { const n = x + d; if (n >= slides.length) { if (o.loop) return 0; setPlaying(false); setEnded(true); return x; } return n < 0 ? slides.length - 1 : n; }); }, [slides.length, o.loop]);
  const wake = useCallback(() => { setUi(true); clearTimeout(hide.current); hide.current = setTimeout(() => setUi(false), 2800); }, []);
  const full = useCallback(() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }, []);
  const quit = useCallback(() => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); exit(); }, [exit]);

  useEffect(() => { if (!playing || !s || sheet) return; const t = setTimeout(() => step(1), s.sec * 1000); return () => clearTimeout(t); }, [playing, s, idx, step, sheet]);
  // Tải trước 3 cảnh kế tiếp.
  useEffect(() => { for (let k = 1; k <= 3; k++) slides[(idx + k) % slides.length]?.items.forEach((x) => void get(x.photo.id, 'fhd').then((u) => { if (u) { const im = new Image(); im.src = u; } })); }, [idx, slides, get]);
  useEffect(() => { wake(); const r = () => setWide(innerWidth > innerHeight); addEventListener('resize', r); document.body.style.overflow = 'hidden'; return () => { removeEventListener('resize', r); document.body.style.overflow = ''; clearTimeout(hide.current); }; }, [wake]);
  // Giữ màn hình sáng khi trình duyệt cho phép.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null, dead = false;
    const on = async () => { try { if (playing && !document.hidden) { const l = await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen'); if (dead) void l?.release(); else lock = l ?? null; } } catch { /* không được cấp */ } };
    void on(); document.addEventListener('visibilitychange', on);
    return () => { dead = true; document.removeEventListener('visibilitychange', on); void lock?.release().catch(() => {}); };
  }, [playing]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (sheet) return;
      if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === ' ' || e.key === 'Enter' || e.key === 'MediaPlayPause') { if ((e.target as HTMLElement).tagName === 'BUTTON' && e.key === 'Enter') return; e.preventDefault(); setPlaying((x) => !x); } else if (e.key === 'Escape' || e.key === 'BrowserBack') { if (!document.fullscreenElement) quit(); return; } else if (e.key === 'f') full(); else return;
      wake();
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [step, quit, full, wake, sheet]);
  useEffect(() => { onReady?.((c) => { if (c.t === 'next') step(1); if (c.t === 'prev') step(-1); if (c.t === 'toggle') setPlaying((x) => !x); if (c.t === 'play') setPlaying(true); if (c.t === 'pause') setPlaying(false); if (c.t === 'exit') quit(); if (c.t === 'opts' && c.opts) save(c.opts); }); }, [onReady, step, quit]);

  const swipe = useRef<{ x: number; y: number } | null>(null);
  if (!s) return <div className="cine grid place-items-center"><div className="grid justify-items-center gap-4"><p>Chưa có ảnh nào để trình chiếu.</p><Btn onClick={quit}>Quay lại</Btn></div></div>;
  const lead = s.items[0]!, p = lead.photo;
  const light = o.portrait === 'cream' && ratio(p) < 1.3;
  const lines = [o.age && !guest ? age?.(p) : '', o.date && p.takenAt ? (p.takenGuessed ? `Khoảng ${p.takenAt.slice(0, 4)}` : fmtDate(p.takenAt, 'long')) : '', o.album ? lead.album : ''].filter(Boolean);
  return (
    <div ref={root} className={`cine ${o.fx === 'film' ? 'film-grain' : ''}`} role="region" aria-label="Trình chiếu Cinema Memories" style={{ cursor: ui ? 'default' : 'none', perspective: 2000 }} onPointerMove={(e) => { if (e.pointerType === 'mouse') wake(); }}
      onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={(e) => { const a = swipe.current; swipe.current = null; if (!a || (e.target as HTMLElement).closest('button,dialog')) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1); else if (dy > 90) quit(); else if (ui && e.pointerType !== 'mouse') setUi(false); else wake(); }}>
      <AnimatePresence initial={false}>
        <motion.div key={idx + ':' + p.id} variants={V[o.fx]} initial="in" animate="on" exit="out" className="absolute inset-0 flex gap-[3px]" style={{ transformOrigin: 'left center', filter: o.fx === 'film' ? 'sepia(.28) contrast(1.04)' : undefined }}>
          {s.items.map((it, k) => <Pic key={it.photo.id} it={it} o={o} i={idx + k} n={s.items.length} playing={playing} />)}
        </motion.div>
      </AnimatePresence>
      {(lines.length > 0 || (o.note && (lead.note || p.caption))) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-[5vw] pt-24 transition-[padding] duration-500" style={{ paddingBottom: ui ? 'max(5vh, 88px)' : 'max(5vh, env(safe-area-inset-bottom))', background: light ? undefined : 'linear-gradient(transparent, rgba(0,0,0,.62))', color: light ? '#4A382E' : '#FBF5EC' }}>
          {o.note && (lead.note || p.caption) && <p className="max-w-3xl font-display text-[clamp(1.15rem,2.5vw,2.2rem)] leading-snug">{p.caption || lead.note}</p>}
          {lines.length > 0 && <p className="mt-2 text-[clamp(.9rem,1.25vw,1.25rem)] opacity-85">{lines.join('  ·  ')}</p>}
        </div>
      )}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-4 pb-10 pt-[max(12px,env(safe-area-inset-top))] transition-opacity duration-500" style={{ opacity: ui ? 1 : 0, pointerEvents: ui ? 'auto' : 'none' }}>
        <span className="pl-1 text-sm opacity-90">{title ?? 'Cinema Memories'}</span>
        <div className="flex"><IconBtn n="gear" label="Tùy chỉnh trình chiếu" onClick={() => setSheet(true)} /><IconBtn n="full" label="Toàn màn hình" onClick={full} /><IconBtn n="close" label="Thoát trình chiếu" onClick={quit} /></div>
      </div>
      <div className="absolute inset-x-0 bottom-0 z-20 grid justify-items-center gap-2 pb-[max(14px,env(safe-area-inset-bottom))] transition-opacity duration-500" style={{ opacity: ui || ended ? 1 : 0, pointerEvents: ui || ended ? 'auto' : 'none' }}>
        <div className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-1"><IconBtn n="prev" label="Ảnh trước" onClick={() => { step(-1); wake(); }} /><IconBtn n={playing ? 'pause' : 'play'} label={playing ? 'Tạm dừng' : 'Phát'} fill={!playing} onClick={() => { if (ended) { setI(0); setEnded(false); } setPlaying(!playing); wake(); }} /><IconBtn n="next" label="Ảnh sau" onClick={() => { step(1); wake(); }} /><span className="px-2 text-sm tabular-nums">{idx + 1}/{slides.length}</span></div>
      </div>
      <Sheet open={sheet} close={() => setSheet(false)} title="Tùy chỉnh trình chiếu"><CineForm o={o} set={save} guest={guest} total={totalSec(slides)} /></Sheet>
    </div>
  );
}
const FX: [Fx, string][] = [['kenburns', 'Ken Burns'], ['crossfade', 'Hòa ảnh'], ['fade', 'Mờ dần'], ['slide', 'Trượt'], ['zoom', 'Phóng nhẹ'], ['film', 'Phim cũ'], ['page', 'Lật trang']];
const PM: [PortraitMode, string][] = [['blur', 'Nền mờ từ chính bức ảnh'], ['two', 'Hai ảnh dọc cạnh nhau'], ['three', 'Ba ảnh dọc cùng lúc'], ['black', 'Nền đen điện ảnh'], ['cream', 'Nền kem photobook']];
export function CineForm({ o, set, guest, total }: { o: CineOpts; set: (p: Partial<CineOpts>) => void; guest?: boolean; total?: number }) {
  return (
    <div className="grid gap-4 text-ink">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Thời gian mỗi ảnh"><div className="flex gap-2"><select className="input" value={[2, 3, 5, 7, 10].includes(o.sec) ? o.sec : 'x'} onChange={(e) => set({ sec: e.target.value === 'x' ? 15 : Number(e.target.value) })}>{[2, 3, 5, 7, 10].map((n) => <option key={n} value={n}>{n} giây</option>)}<option value="x">Tự chọn</option></select>{![2, 3, 5, 7, 10].includes(o.sec) && <input aria-label="Số giây" className="input" type="number" min={1} max={600} value={o.sec} onChange={(e) => set({ sec: Math.max(1, Math.min(600, Number(e.target.value) || 1)) })} />}</div></Field>
        <Field label="Độ dài"><select className="input" value={o.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })}><option value={0}>Tất cả ảnh</option>{[1, 3, 5, 10, 30].map((n) => <option key={n} value={n}>Tổng hợp {n} phút</option>)}</select></Field>
        <Field label="Chuyển ảnh"><select className="input" value={o.fx} onChange={(e) => set({ fx: e.target.value as Fx })}>{FX.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
        <Field label="Ảnh dọc trên màn hình ngang"><select className="input" value={o.portrait} onChange={(e) => set({ portrait: e.target.value as PortraitMode })}>{PM.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
      </div>
      <div className="grid gap-x-8 sm:grid-cols-2">
        <Toggle label="Phát lặp" on={o.loop} set={(loop) => set({ loop })} /><Toggle label="Phát ngẫu nhiên" on={o.shuffle} set={(shuffle) => set({ shuffle })} />
        <Toggle label="Hiện ngày tháng" on={o.date} set={(date) => set({ date })} /><Toggle label="Hiện tên album" on={o.album} set={(album) => set({ album })} />
        <Toggle label="Hiện lời nhật ký" on={o.note} set={(note) => set({ note })} />{!guest && <Toggle label="Hiện tuổi của con" on={o.age} set={(age) => set({ age })} />}
      </div>
      {total !== undefined && <p className="text-soft text-sm">Một lượt dài khoảng {total >= 60 ? `${Math.floor(total / 60)} phút ${Math.round(total % 60)} giây` : `${Math.round(total)} giây`}.</p>}
    </div>
  );
}
