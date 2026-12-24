import QRCode from 'qrcode';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { mode } from '@/data/db';
import { sb, syncNow, useCloud, useRole } from '@/data/cloud';
import { patchMany } from '@/data/repo';
import { useLib } from '@/data/lib';
import { Link as LinkTo } from 'react-router-dom';
import { ask, Btn, download, Field, Sheet, toast, Toggle } from '@/ui/kit';
import { PublicAlbum } from './PublicFolder';
import { onVercel } from '@/data/vshare';
import { VercelSheet } from './ShareVercel';

export interface LinkRow { id: string; token: string; label: string; album_ids: string[]; has_pin: boolean; expires_at: string | null; revoked_at: string | null; allow_download: boolean; allow_comments: boolean; allow_reactions: boolean; allow_upload: boolean; created_at: string }
export const shareUrl = (token: string) => `${location.origin}${location.pathname}#/s/${token}`;

export function Qr({ url, name }: { url: string; name: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { void QRCode.toDataURL(url, { width: 720, margin: 2, color: { dark: '#3A2E27', light: '#FFFFFF' } }).then(setSrc); }, [url]);
  return src ? <div className="grid justify-items-center gap-2"><img src={src} width={190} height={190} alt="Mã QR mở album" className="rounded-lg" /><Btn sm kind="ghost" onClick={async () => download(await (await fetch(src)).blob(), `${name} - QR.png`)}>Lưu mã QR để in</Btn></div> : null;
}
export function LinkCard({ l, reload, onRevoke, extra }: { l: LinkRow; reload: () => void; onRevoke?: () => Promise<boolean>; extra?: ReactNode }) {
  const [open, setOpen] = useState(false), albums = useLib((s) => s.m.albums), url = shareUrl(l.token);
  const dead = !!l.revoked_at || (!!l.expires_at && Date.parse(l.expires_at) < Date.now());
  const names = l.album_ids.map((x) => albums.get(x)?.title).filter(Boolean).join(', ');
  const copy = async () => { await navigator.clipboard.writeText(url); toast('Đã sao chép đường link'); };
  return (
    <li className="card grid gap-3 p-4" style={{ opacity: dead ? 0.6 : 1 }}>
      <div><b className="font-semibold">{l.label || names || 'Đường link'}</b><p className="text-sm text-soft">{[l.label && names, l.revoked_at ? 'đã thu hồi' : l.expires_at ? `${dead ? 'đã hết hạn' : 'hạn đến'} ${new Date(l.expires_at).toLocaleString('vi-VN')}` : 'không hết hạn', l.has_pin && 'có mã PIN', l.allow_download && 'cho tải ảnh', l.allow_upload && 'nhận thêm ảnh'].filter(Boolean).join(' · ')}</p></div>
      {!dead && <><div className="flex flex-wrap gap-2"><Btn sm kind="fill" icon="copy" onClick={copy}>Sao chép</Btn>{'share' in navigator && <Btn sm icon="share" onClick={() => void navigator.share({ title: 'Chuyện nhà mình', url }).catch(() => {})}>Gửi qua Zalo, Viber, Messenger…</Btn>}<a className="btn btn-line btn-sm" href={`viber://forward?text=${encodeURIComponent(url)}`}>Viber</a><Btn sm onClick={() => setOpen(!open)}>Mã QR</Btn><Btn sm kind="danger" onClick={async () => { if (!(await ask('Thu hồi đường link?', 'Người đang có đường link này sẽ không mở được album nữa. Ảnh họ đã lưu trước đó thì không lấy lại được.', 'Thu hồi', true))) return; const bad = onRevoke ? !(await onRevoke()) : !!(await sb()!.from('share_links').update({ revoked_at: new Date().toISOString() }).eq('id', l.id)).error; if (bad) toast('Chưa thu hồi được, kiểm tra mạng rồi thử lại.', { bad: true }); else { toast('Đã thu hồi đường link'); reload(); } }}>Thu hồi</Btn></div>{extra}{open && <Qr url={url} name={l.label || names || 'VTP Memories'} />}</>}
    </li>
  );
}
export function useLinks(albumId?: string) {
  const [l, set] = useState<LinkRow[] | null>(null);
  const load = useCallback(async () => { let q = sb()!.from('share_links').select('*').order('created_at', { ascending: false }); if (albumId) q = q.contains('album_ids', [albumId]); const { data } = await q; set((data ?? []) as LinkRow[]); }, [albumId]);
  return [l, load] as const;
}
type SheetProps = { albumIds: string[]; title: string; close: () => void };
export const ShareSheet = (p: SheetProps) => (onVercel && mode === 'real' ? <VercelSheet {...p} /> : <SupabaseSheet {...p} />);
function SupabaseSheet({ albumIds, title, close }: SheetProps) {
  const member = useCloud((s) => s.member), role = useRole(), [links, load] = useLinks(albumIds.length === 1 ? albumIds[0] : undefined);
  const [o, setO] = useState({ label: '', pin: '', days: '30', download: false, comments: false, reactions: true, upload: false }), [busy, setBusy] = useState(false);
  useEffect(() => { if (member && role === 'owner') void load(); }, [member, role, load]);
  if (mode === 'demo') return <Sheet open close={close} title="Chia sẻ album"><p>Dữ liệu minh họa không chia sẻ ra ngoài được.</p></Sheet>;
  if (!member) return <Sheet open close={close} title={`Chia sẻ “${title}”`}><div className="grid gap-5"><PublicAlbum id={albumIds[0]!} title={title} /><p className="text-sm text-soft">Muốn mỗi album một link riêng, có mã PIN và lật sách ngay trên web thì cần <LinkTo className="underline" to="/ca-nhan/dong-bo">nối máy chủ</LinkTo>.</p></div></Sheet>;
  if (role !== 'owner') return <Sheet open close={close} title="Chia sẻ album"><p>Chỉ chủ sở hữu tạo được đường link chia sẻ.</p></Sheet>;
  const make = async () => {
    if (o.pin && !/^\d{4,8}$/.test(o.pin)) { toast('Mã PIN gồm 4 đến 8 chữ số', { bad: true }); return; }
    setBusy(true);
    try {
      const m = useLib.getState().m.albums, need = o.pin ? 'link_pin' : 'link';
      const change = albumIds.map((x) => m.get(x)!).filter((a) => a && (a.privacy === 'private' || a.privacy === 'family' || (a.privacy === 'link_pin' && !o.pin)));
      if (change.length && !(await ask('Mở quyền xem album?', `“${change.map((a) => a.title).join('”, “')}” đang ở mức riêng tư hơn. Để đường link hoạt động, album sẽ chuyển sang “${o.pin ? 'Có đường link và mã PIN' : 'Người có đường link'}”.`, 'Mở quyền xem'))) return;
      if (change.length) { await patchMany('albums', change.map((a) => [a.id, { privacy: need, status: 'published' }])); await syncNow(); }
      const { data, error } = await sb()!.from('share_links').insert({ family_id: member.family_id, album_ids: albumIds, label: o.label.trim(), expires_at: o.days ? new Date(Date.now() + Number(o.days) * 864e5).toISOString() : null, allow_download: o.download, allow_comments: o.comments, allow_reactions: o.reactions, allow_upload: o.upload }).select().single();
      if (error) throw error;
      if (o.pin) { const r = await sb()!.rpc('set_share_pin', { link: data.id, pin: o.pin }); if (r.error) { await sb()!.from('share_links').delete().eq('id', data.id); throw r.error; } }
      await navigator.clipboard.writeText(shareUrl(data.token)).then(() => toast('Đã tạo và sao chép đường link'), () => toast('Đã tạo đường link'));
      await load();
    } catch { toast('Chưa tạo được đường link. Kiểm tra mạng rồi thử lại.', { bad: true }); } finally { setBusy(false); }
  };
  return (
    <Sheet open close={close} title={`Chia sẻ ${albumIds.length > 1 ? `${albumIds.length} album` : `“${title}”`}`}>
      <div className="grid gap-4"><Field label="Gửi cho ai" hint="Chỉ để bạn nhớ, người nhận không thấy."><input className="input" placeholder="Ví dụ: Ông bà Nội" value={o.label} onChange={(e) => setO({ ...o, label: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Thời hạn"><select className="input" value={o.days} onChange={(e) => setO({ ...o, days: e.target.value })}><option value="1">1 ngày</option><option value="7">7 ngày</option><option value="30">30 ngày</option><option value="365">1 năm</option><option value="">Không hết hạn</option></select></Field><Field label="Mã PIN (không bắt buộc)"><input className="input" inputMode="numeric" autoComplete="off" maxLength={8} placeholder="4 đến 8 số" value={o.pin} onChange={(e) => setO({ ...o, pin: e.target.value.replace(/\D/g, '') })} /></Field></div>
        <div><Toggle label="Cho tải ảnh về" on={o.download} set={(v) => setO({ ...o, download: v })} /><Toggle label="Cho thả tim" on={o.reactions} set={(v) => setO({ ...o, reactions: v })} /><Toggle label="Cho gửi lời nhắn" on={o.comments} set={(v) => setO({ ...o, comments: v })} /><Toggle label="Cho người thân góp thêm ảnh" hint="Ảnh góp vào nằm trong hộp chờ, bạn duyệt rồi mới hiện." on={o.upload} set={(v) => setO({ ...o, upload: v })} /></div>
        <Btn kind="fill" disabled={busy} onClick={make}>{busy ? 'Đang tạo…' : 'Tạo đường link'}</Btn>
        <p className="text-sm text-soft">Bản chia sẻ đã bỏ GPS và thông tin máy ảnh. Không ứng dụng nào ngăn được hoàn toàn việc người xem chụp màn hình, nên hãy gửi cho người bạn tin.</p>
        {!!links?.length && <><h3 className="pt-3 text-xl">Đường link đã tạo</h3><ul className="grid gap-3">{links.map((l) => <LinkCard key={l.id} l={l} reload={load} />)}</ul></>}</div>
    </Sheet>
  );
}
