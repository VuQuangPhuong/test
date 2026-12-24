import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CineCmd } from '@/cinema/Cinema';
import { CineForm, loadOpts } from '@/cinema/Cinema';
import { sb } from '@/data/cloud';
import { Btn } from '@/ui/kit';
import { Icon } from '@/ui/icons';

export default function Remote() {
  const { ch } = useParams(), nav = useNavigate(), c = useRef<RealtimeChannel | null>(null), [on, setOn] = useState(false), [o, setO] = useState(loadOpts);
  useEffect(() => { const s = sb(); if (!s || !ch) return; const x = s.channel(`tv:${ch}`).subscribe((st) => setOn(st === 'SUBSCRIBED')); c.current = x; return () => { void s.removeChannel(x); }; }, [ch]);
  const send = (payload: CineCmd) => void c.current?.send({ type: 'broadcast', event: 'cmd', payload });
  const B = ({ n, l, t, big }: { n: string; l: string; t: CineCmd['t']; big?: boolean }) => <button aria-label={l} disabled={!on} onClick={() => send({ t })} className={`grid place-items-center rounded-full ${big ? 'h-32 w-32 bg-fill text-onfill' : 'h-24 w-24 border border-line bg-paper'}`}><Icon n={n} size={big ? 52 : 38} /></button>;
  return <div className="wrap page-pad max-w-xl"><h1 className="text-4xl">Điều khiển TV</h1><p className="pb-10 pt-1 text-soft" role="status">{on ? 'Đã nối với TV' : 'Đang nối…'}</p><div className="flex items-center justify-between"><B n="prev" l="Ảnh trước" t="prev" /><B n="pause" l="Phát hoặc tạm dừng" t="toggle" big /><B n="next" l="Ảnh sau" t="next" /></div><div className="py-10"><CineForm guest o={o} set={(p) => { setO((x) => ({ ...x, ...p })); send({ t: 'opts', opts: p }); }} /></div><Btn kind="danger" onClick={() => { send({ t: 'exit' }); nav('/ca-nhan/tv'); }}>Dừng chiếu trên TV</Btn></div>;
}
