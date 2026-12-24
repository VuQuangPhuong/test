import { useCallback, useEffect, useState } from 'react';
import { patchMany } from '@/data/repo';
import { useLib } from '@/data/lib';
import { alive, FREE_BYTES, mineLinks, publish, revoke, usedBytes, vKey, type VLink, vLinks, vLogin, vLogout, vStatus } from '@/data/vshare';
import { ask, Btn, Field, Sheet, toast, Toggle } from '@/ui/kit';
import { LinkCard, shareUrl } from './Share';

const msg = (e: unknown) => (e as Error).message || 'Kiểm tra mạng rồi thử lại.';
function useVercel() {
  const [st, setSt] = useState<{ blob: boolean; password: boolean } | null>(null), [links, setLinks] = useState<VLink[] | null>(null), [mine, setMine] = useState<Record<string, VLink>>({}), [err, setErr] = useState(''), [inside, setIn] = useState(!!vKey());
  const load = useCallback(async () => {
    setErr('');
    try { const s = await vStatus(); setSt(s); if (!s.blob || !s.password || !vKey()) return; setMine(await mineLinks()); setLinks(await vLinks()); setIn(true); }
    catch (e) { if ((e as { code?: string }).code === 'password') { vLogout(); setIn(false); } setErr(msg(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { st, links, mine, err, inside, load, setIn };
}
/** Màn hình chờ, thiếu cài đặt hoặc cần mật khẩu; trả về null khi đã sẵn sàng. */
function Gate({ v }: { v: ReturnType<typeof useVercel> }) {
  const [k, setK] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  if (!v.st) return v.err ? <div className="grid gap-3"><p role="alert">{v.err}</p><div><Btn onClick={() => void v.load()}>Thử lại</Btn></div></div> : <p className="text-soft">Đang kết nối…</p>;
  if (!v.st.blob || !v.st.password) return <div className="grid gap-3"><p>Trang này còn thiếu cài đặt trên Vercel:</p><ul className="grid list-disc gap-2 pl-5">{!v.st.blob && <li>Tạo kho ảnh: mở dự án trên Vercel, vào Storage, tạo Blob ở chế độ <b className="font-semibold">Private</b> rồi nối với dự án.</li>}{!v.st.password && <li>Thêm biến <b className="font-semibold">VTP_PASSWORD</b> (từ 10 ký tự) trong Settings, Environment Variables.</li>}</ul><p className="text-soft">Xong thì vào Deployments, bấm Redeploy rồi mở lại trang này.</p></div>;
  if (v.inside) return null;
  return <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setBad(''); try { await vLogin(k); v.setIn(true); await v.load(); } catch (x) { setBad(msg(x)); } finally { setBusy(false); } }}><Field label="Mật khẩu chia sẻ" hint="Là VTP_PASSWORD bạn đã đặt trên Vercel. Máy này chỉ hỏi một lần; người nhận link không cần biết."><input required type="password" autoComplete="current-password" className="input" value={k} onChange={(e) => setK(e.target.value)} /></Field>{bad && <p role="alert" className="text-accent">{bad}</p>}<div><button className="btn btn-fill" disabled={busy || !k}>{busy ? 'Đang kiểm tra…' : 'Tiếp tục'}</button></div></form>;
}
function Card({ l, v }: { l: VLink; v: ReturnType<typeof useVercel> }) {
  const [p, setP] = useState(''), here = l.id in v.mine;
  const update = async () => { setP('Đang cập nhật…'); try { await publish({ link: l, albumIds: l.album_ids }, (d, t) => t && setP(`Đang gửi ảnh ${d}/${t}`)); toast('Người nhận đã thấy bản mới nhất'); await v.load(); } catch (e) { toast(msg(e), { bad: true }); } finally { setP(''); } };
  return <LinkCard l={{ ...l, label: l.label || l.titles.join(', ') }} reload={() => void v.load()} onRevoke={() => revoke(l.id).then(() => true, () => false)} extra={<p className="text-sm text-soft">{Object.keys(l.photos).length} ảnh, cập nhật {new Date(l.updated_at).toLocaleString('vi-VN')}{l.auto && here ? '. Ảnh mới tự được thêm.' : '.'} {here ? <button className="underline" disabled={!!p} onClick={update}>{p || 'Cập nhật ngay'}</button> : 'Link này tạo từ máy khác nên chỉ cập nhật được ở máy đó.'}</p>} />;
}
const Used = ({ links }: { links: VLink[] }) => <p className="text-sm text-soft">Kho miễn phí: đã dùng khoảng {Math.round(usedBytes(links) / 1e6)} MB trên {Math.round(FREE_BYTES / 1e6)} MB.</p>;

export function VercelLinks() {
  const v = useVercel(), g = <Gate v={v} />;
  if (!v.st || !v.st.blob || !v.st.password || !v.inside) return g;
  return <div className="grid gap-4"><p className="text-soft">Mở một album rồi bấm Chia sẻ để tạo đường link mới.</p>{v.err && <p role="alert" className="text-accent">{v.err}</p>}{v.links && <Used links={v.links} />}<ul className="grid gap-3">{v.links?.map((l) => <Card key={l.id} l={l} v={v} />)}</ul>{v.links && !v.links.length && <p>Chưa có đường link nào.</p>}</div>;
}
export function VercelSheet({ albumIds, title, close }: { albumIds: string[]; title: string; close: () => void }) {
  const v = useVercel(), [o, setO] = useState({ label: '', pin: '', days: '30', download: false, auto: true, all: false }), [busy, setBusy] = useState('');
  const make = async () => {
    if (o.pin && !/^\d{6,8}$/.test(o.pin)) { toast('Mã PIN gồm 6 đến 8 chữ số', { bad: true }); return; }
    const s = useLib.getState();
    if (o.all) { const n = s.albums.filter((a) => a.kind === 'album' && !a.hidden).length; if (!(await ask('Chia sẻ tất cả album?', `Người có đường link xem được mọi album có ảnh (hiện có ${n} album, kể cả album của con)${o.auto ? ' và cả album thêm sau này' : ''}. Album bạn đặt là Ẩn thì không có trong đó.`, 'Chia sẻ tất cả'))) return; }
    else {
      const change = albumIds.map((x) => s.m.albums.get(x)!).filter((a) => a && (a.privacy === 'private' || a.privacy === 'family'));
      if (change.length && !(await ask('Mở quyền xem album?', `“${change.map((a) => a.title).join('”, “')}” đang để riêng tư. Bản xem của ảnh trong album sẽ được đưa lên kho trên Vercel để người có đường link mở được.`, 'Mở quyền xem'))) return;
      if (change.length) await patchMany('albums', change.map((a) => [a.id, { privacy: o.pin ? 'link_pin' : 'link', status: 'published' }]));
    }
    setBusy('Đang chuẩn bị…');
    try {
      const l = await publish({ albumIds, make: { label: o.label.trim(), pin: o.pin, expiresAt: o.days ? new Date(Date.now() + Number(o.days) * 864e5).toISOString() : null, download: o.download, auto: o.auto, all: o.all } }, (d, t) => t && setBusy(`Đang gửi ảnh ${d}/${t}, đừng đóng trang…`));
      await navigator.clipboard.writeText(shareUrl(l.token)).then(() => toast('Đã tạo và sao chép đường link'), () => toast('Đã tạo đường link'));
      await v.load();
    } catch (e) { toast(msg(e), { bad: true }); } finally { setBusy(''); }
  };
  const ready = v.st?.blob && v.st.password && v.inside, list = v.links?.filter((l) => alive(l) && (l.all || l.album_ids.some((x) => albumIds.includes(x))));
  return (
    <Sheet open close={close} title={`Chia sẻ “${title}”`}>{!ready ? <Gate v={v} /> :
      <div className="grid gap-4">{v.err && <p role="alert" className="text-accent">{v.err}</p>}<Field label="Gửi cho ai" hint="Chỉ để bạn nhớ, người nhận không thấy."><input className="input" placeholder="Ví dụ: Ông bà Nội" value={o.label} onChange={(e) => setO({ ...o, label: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Thời hạn"><select className="input" value={o.days} onChange={(e) => setO({ ...o, days: e.target.value })}><option value="1">1 ngày</option><option value="7">7 ngày</option><option value="30">30 ngày</option><option value="365">1 năm</option><option value="">Không hết hạn</option></select></Field><Field label="Mã PIN (không bắt buộc)"><input className="input" inputMode="numeric" autoComplete="off" maxLength={8} placeholder="6 đến 8 số" value={o.pin} onChange={(e) => setO({ ...o, pin: e.target.value.replace(/\D/g, '') })} /></Field></div>
        <div><Toggle label="Tự thêm ảnh mới vào link" hint="Có ảnh mới trong album thì người nhận cũng thấy, khi ứng dụng đang mở trên máy này." on={o.auto} set={(x) => setO({ ...o, auto: x })} /><Toggle label="Gồm tất cả album" hint="Một đường link xem cả cuốn, hợp để mở trên điện thoại của bạn. Album đặt Ẩn thì không có." on={o.all} set={(x) => setO({ ...o, all: x })} /><Toggle label="Cho tải ảnh về" on={o.download} set={(x) => setO({ ...o, download: x })} /></div>
        <Btn kind="fill" disabled={!!busy} onClick={make}>{busy || 'Tạo đường link'}</Btn>
        <p className="text-sm text-soft">Ảnh gốc ở lại máy này; chỉ bản xem đã bỏ GPS và thông tin máy ảnh được gửi lên. Video chỉ hiện ảnh đại diện. Không ứng dụng nào ngăn được người xem chụp màn hình, nên hãy gửi cho người bạn tin.</p>
        {v.links && <Used links={v.links} />}
        {!!list?.length && <><h3 className="pt-3 text-xl">Đường link đang dùng</h3><ul className="grid gap-3">{list.map((l) => <Card key={l.id} l={l} v={v} />)}</ul></>}</div>}
    </Sheet>
  );
}
