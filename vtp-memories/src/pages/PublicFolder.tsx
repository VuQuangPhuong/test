import { useEffect, useState } from 'react';
import { choosePub, dropPub, loadPub, setPubAlbum, setPubLink, updatePub, usePub } from '@/data/publicFolder';
import { folderApi } from '@/data/importer';
import { useLib } from '@/data/lib';
import { ask, Btn, Field, toast, Toggle } from '@/ui/kit';
import { Qr } from './Share';

const pick = async () => { try { if (await choosePub()) { toast('Đã chọn thư mục chia sẻ'); void run(); } } catch (e) { toast((e as Error).message, { bad: true }); } };
const run = async () => { const n = await updatePub(true), s = usePub.getState(); if (s.error) toast(s.error, { bad: true }); else if (n === null) { if (s.cfg) toast('Chưa được phép ghi vào thư mục. Hãy bấm Cho phép khi trình duyệt hỏi.', { bad: true }); } else toast(n ? 'Thư mục chia sẻ đã cập nhật' : 'Thư mục chia sẻ đang là bản mới nhất'); };
const toggle = async (id: string, title: string, on: boolean) => {
  if (on && !(await ask('Đưa album vào thư mục chia sẻ?', `Ai có link của thư mục đều xem và tải được “${title}”, kể cả ảnh bạn thêm sau này.`, 'Đưa vào'))) return;
  await setPubAlbum(id, on);
  if (on && !useLib.getState().links.get(id)?.length) { toast('Album chưa có ảnh. Khi có ảnh, PDF sẽ tự được tạo.'); return; }
  await run();
};
function Status() {
  const { busy, error, ask: need } = usePub();
  if (busy) return <p role="status">Đang tạo PDF “{busy.title}” {busy.d}/{busy.t} trang</p>;
  return error ? <p role="alert" className="text-accent">{error}</p> : need ? <p className="text-soft">Trình duyệt cần bạn cho phép ghi lại vào thư mục. Bấm Cập nhật ngay.</p> : null;
}
function Link() {
  const cfg = usePub((s) => s.cfg)!, [e, setE] = useState(false), [url, setUrl] = useState(cfg.url ?? ''), [until, setUntil] = useState(cfg.until ?? ''), [qr, setQr] = useState(false);
  if (!cfg.url || e) return <form className="grid gap-3" onSubmit={(x) => { x.preventDefault(); const u = url.trim(); if (u && !/^https:\/\/\S+$/.test(u)) { toast('Link phải bắt đầu bằng https://', { bad: true }); return; } void setPubLink(u, until); setE(false); }}><Field label="Dán link OneDrive của thư mục này" hint="Trong OneDrive: bấm Chia sẻ, chọn Bất cứ ai, Có thể xem, rồi sao chép liên kết. Chỉ làm một lần."><input className="input" inputMode="url" placeholder="https://…" value={url} onChange={(x) => setUrl(x.target.value)} /></Field><Field label="Ngày link hết hạn (nếu có)"><input type="date" className="input" value={until} onChange={(x) => setUntil(x.target.value)} /></Field><div><button className="btn btn-fill btn-sm">Lưu link</button></div></form>;
  const left = cfg.until ? Math.ceil((new Date(cfg.until + 'T00:00').getTime() - Date.now()) / 864e5) : null;
  return <div className="grid gap-3">{left !== null && <p className={left <= 14 ? 'text-accent' : 'text-sm text-soft'}>{left <= 0 ? 'Link đã hết hạn. Hãy gia hạn hoặc tạo link mới trong OneDrive rồi sửa ở đây.' : `Link hết hạn ngày ${new Date(cfg.until + 'T00:00').toLocaleDateString('vi-VN')}${left <= 14 ? `, còn ${left} ngày. Nhớ gia hạn trong OneDrive.` : '.'}`}</p>}<div className="flex flex-wrap gap-2"><Btn sm kind="fill" icon="copy" onClick={async () => { await navigator.clipboard.writeText(cfg.url!); toast('Đã sao chép đường link'); }}>Sao chép link</Btn>{'share' in navigator && <Btn sm icon="share" onClick={() => void navigator.share({ title: 'Chuyện nhà mình', url: cfg.url }).catch(() => {})}>Gửi qua ứng dụng khác</Btn>}<Btn sm onClick={() => setQr(!qr)}>Mã QR</Btn><Btn sm kind="ghost" onClick={() => setE(true)}>Sửa link</Btn></div>{qr && <Qr url={cfg.url} name="VTP Memories" />}</div>;
}
const Setup = () => <div className="grid gap-3"><p>Tạo một thư mục riêng trong OneDrive, ví dụ <b className="font-semibold">VTP_CHIA_SE</b>, rồi chọn nó ở đây. Album bạn chọn sẽ được ghi vào đó thành file PDF và tự cập nhật khi có ảnh mới.</p><p className="text-soft">Đừng chọn thư mục ảnh gốc: ảnh gốc còn mang tọa độ nơi chụp.</p><div><Btn kind="fill" icon="folder" onClick={pick}>Chọn thư mục chia sẻ</Btn></div></div>;
const Off = () => <p className="text-soft">Mở ứng dụng bằng Chrome hoặc Edge trên máy tính để dùng thư mục chia sẻ.</p>;

/** Trong hộp Chia sẻ của một album. */
export function PublicAlbum({ id, title }: { id: string; title: string }) {
  const { cfg, ready, busy } = usePub(); useEffect(() => { void loadPub(); }, []);
  if (!folderApi()) return <Off />; if (!ready) return null; if (!cfg) return <Setup />;
  const f = cfg.files[id];
  return <div className="grid gap-4"><Toggle label={`Đưa vào “${cfg.name}”`} hint={f ? `${f.name}, ghi lúc ${new Date(f.at).toLocaleString('vi-VN')}` : 'Album được ghi thành một file PDF, đã bỏ thông tin nơi chụp. Video không có trong PDF.'} on={cfg.albums.includes(id)} set={(on) => { if (!busy) void toggle(id, title, on); }} /><Status /><Link /></div>;
}
/** Trang Cá nhân → Đường link. */
export function PublicFolder() {
  const { cfg, ready, busy } = usePub(), albums = useLib((s) => s.albums), links = useLib((s) => s.links); useEffect(() => { void loadPub(); }, []);
  if (!folderApi()) return <Off />; if (!ready) return null; if (!cfg) return <Setup />;
  return <div className="grid gap-5"><div className="flex flex-wrap items-center gap-2"><b className="font-semibold">{cfg.name}</b><Btn sm kind="fill" disabled={!!busy} onClick={() => void run()}>Cập nhật ngay</Btn><Btn sm onClick={pick}>Đổi thư mục</Btn><Btn sm kind="ghost" onClick={async () => { if (await ask('Ngừng dùng thư mục chia sẻ?', 'Các file PDF đã tạo vẫn nằm trong thư mục. Muốn mọi người không xem được nữa, hãy xóa file hoặc tắt link trong OneDrive.', 'Ngừng dùng')) await dropPub(); }}>Ngừng dùng</Btn></div><Status /><Link /><div><h3 className="text-xl">Album trong thư mục chia sẻ</h3><p className="text-soft">Mặc định không album nào được chia sẻ. Tắt đi thì file PDF của album đó bị xóa khỏi thư mục.</p>{albums.filter((a) => a.kind === 'album' && !a.hidden && (links.get(a.id)?.length ?? 0) > 0).map((a) => <Toggle key={a.id} label={a.title} on={cfg.albums.includes(a.id)} set={(on) => { if (!busy) void toggle(a.id, a.title, on); }} />)}</div></div>;
}
