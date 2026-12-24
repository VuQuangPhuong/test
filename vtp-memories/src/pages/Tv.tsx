import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import type { CineItem } from '@/core/playlist';
import { Cinema, type CineCmd } from '@/cinema/Cinema';
import { cloudCfg, fn, sb } from '@/data/cloud';
import { Mark } from '@/ui/Logo';
import { MediaCtx } from '@/ui/media';
import { useGuest } from './Shared';

interface S { id: string; code: string; secret: string; channel: string; expiresAt: string }
/** Màn hình TV: hiện mã, chờ điện thoại ghép, rồi trình chiếu và nghe lệnh. */
export default function Tv() {
  const [s, setS] = useState<S | null>(null), [token, setToken] = useState<string>(), [err, setErr] = useState(''), [qr, setQr] = useState('');
  const base = location.origin + location.pathname;
  useEffect(() => { let live = true; const make = async () => { try { const x = await fn<S>('tv', { action: 'create' }); if (live) setS(x); } catch (e) { if (live) setErr((e as Error).message); } }; if (cloudCfg()) void make(); else setErr('Trang này chưa được nối với máy chủ của gia đình.'); void QRCode.toDataURL(`${base}#/ca-nhan/tv`, { margin: 1, width: 400, color: { dark: '#F5EDE3', light: '#14100D' } }).then(setQr); return () => { live = false; }; }, [base]);
  useEffect(() => { if (!s || token) return; const t = setInterval(async () => { try { const r = await fn<{ paired: boolean; token?: string; expired?: boolean }>('tv', { action: 'status', id: s.id, secret: s.secret }); if (r.paired) setToken(r.token); else if (r.expired) setS(await fn<S>('tv', { action: 'create' })); } catch { /* thử lại ở nhịp sau */ } }, 3000); return () => clearInterval(t); }, [s, token]);
  if (token && s) return <Play token={token} channel={s.channel} end={() => { setToken(undefined); location.reload(); }} />;
  return <main className="grid min-h-[100dvh] place-content-center justify-items-center gap-8 bg-[#14100D] px-6 text-center text-[#F5EDE3]" style={{ ['--bg' as string]: '#14100D' }}><Mark size={110} /><h1 className="text-[clamp(2.4rem,5vw,5rem)]">Chuyện nhà mình</h1>{err ? <p className="text-2xl">{err}</p> : s ? <><p className="text-[clamp(1.1rem,1.8vw,1.8rem)] opacity-80">Trên điện thoại, mở VTP Memories, vào Cá nhân, chọn TV rồi nhập mã</p><p className="font-display text-[clamp(4rem,11vw,11rem)] leading-none tracking-[.12em] tabular-nums">{s.code.slice(0, 3)} {s.code.slice(3)}</p>{qr && <img src={qr} width={170} height={170} alt="Mã QR mở trang ghép TV" />}</> : <p>Đang lấy mã…</p>}</main>;
}
function Play({ token, channel, end }: { token: string; channel: string; end: () => void }) {
  const g = useGuest(token), [items, setItems] = useState<CineItem[] | null>(null), run = useRef<(c: CineCmd) => void>(() => {});
  const { o, photos, media, err } = g;
  useEffect(() => { if (!o || o.need) return; void Promise.all(o.albums.map(async (a) => (await photos(a)).map((photo, i): CineItem => ({ photo, album: a.title, note: i === 0 ? a.intro?.split('\n')[0] : undefined })))).then((x) => setItems(x.flat())); }, [o, photos]);
  useEffect(() => { const c = sb()!, ch = c.channel(`tv:${channel}`).on('broadcast', { event: 'cmd' }, ({ payload }) => run.current(payload as CineCmd)).subscribe(); return () => { void c.removeChannel(ch); }; }, [channel]);
  if (err) return <main className="grid min-h-[100dvh] place-content-center bg-[#14100D] text-2xl text-[#F5EDE3]">{err.message}</main>;
  return items ? <MediaCtx.Provider value={media}><Cinema guest items={items} exit={end} title="Chuyện nhà mình" onReady={(f) => { run.current = f; }} /></MediaCtx.Provider> : <main className="grid min-h-[100dvh] place-content-center bg-[#14100D] text-2xl text-[#F5EDE3]">Đã ghép, đang lấy ảnh…</main>;
}
