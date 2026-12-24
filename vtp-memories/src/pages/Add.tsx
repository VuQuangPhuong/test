import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, mode } from '@/data/db';
import { useLib } from '@/data/lib';
import { onMobileData, retryUploads, runUploads, uploadPolicy, useCloud } from '@/data/cloud';
import { kvSet } from '@/data/db';
import { allowed, folderApi, fromDrop, fromInput, getFolders, ImportRun, type Incoming, markSeen, saveFolders, scanFolder, type SyncFolder } from '@/data/importer';
import { patchMany } from '@/data/repo';
import { uid } from '@/core/types';
import { fmtDate } from '@/core/dates';
import { ask, Btn, Field, fmtBytes, LinkBtn, toast, Toggle } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { Img } from '@/ui/media';
import { openPhoto } from '@/ui/Lightbox';
import { NewAlbum } from './Albums';

let current: ImportRun | null = null;
export default function Add() {
  const [q, setQ] = useSearchParams(), albums = useLib((s) => s.albums), photos = useLib((s) => s.m.photos), member = useCloud((s) => s.member);
  const [albumId, setAlbum] = useState(q.get('album') ?? ''), [keep, setKeep] = useState(false), [gps, setGps] = useState(() => localStorage.getItem('vtp.gps') === '1'), [make, setMake] = useState(false), [over, setOver] = useState(false), [, bump] = useState(0);
  const [folders, setFolders] = useState<SyncFolder[]>([]), files = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const ups = useLiveQuery(async () => { const a = await db.uploads.toArray(); return { n: a.length, bad: a.filter((u) => u.status === 'failed').length, left: a.reduce((s, u) => s + u.bytes - u.sent, 0) }; }, []), pol = useLiveQuery(() => uploadPolicy(), []);
  const frame = useRef(0), re = useCallback(() => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => bump((x) => x + 1)); }, []);
  const start = useCallback(async (inc: Incoming[], o: { albumId?: string | null; keepFolders?: boolean } = {}) => {
    if (!inc.length) { toast('Không có ảnh nào trong phần bạn vừa chọn'); return null; }
    if (current?.running) { toast('Đang nhập một lượt khác, đợi xong nhé'); return null; }
    current = new ImportRun(inc, { albumId: o.albumId ?? (albumId || null), keepFolders: o.keepFolders ?? keep, useGps: gps }, re);
    re(); await current.run(); re();
    const c = current.counts; toast([c.done && `Đã thêm ${c.done} ảnh`, c.duplicate && `${c.duplicate} ảnh đã có sẵn`, c.failed && `${c.failed} ảnh lỗi`].filter(Boolean).join(', '), { bad: !c.done && !!c.failed });
    return current;
  }, [albumId, keep, gps, re]);
  const pull = useCallback(async (f: SyncFolder, askPerm: boolean) => { if (!(await allowed(f.handle, askPerm))) { if (askPerm) toast('Chưa được cấp quyền đọc thư mục', { bad: true }); return; } const inc = await scanFolder(f); if (!inc.length) { if (askPerm) toast(`“${f.name}” không có ảnh mới`); await markSeen(f, [], []); } else { const r = await start(inc, { albumId: f.albumId, keepFolders: f.keepFolders }); if (r) await markSeen(f, inc, r.items); } setFolders(await getFolders()); }, [start]);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    void getFolders().then(setFolders);
    if (q.get('chia-se') !== null) void (async () => { const c = await caches.open('vtp-share'), out: Incoming[] = []; for (const r of await c.keys()) { const x = (await c.match(r))!; const name = decodeURIComponent(x.headers.get('x-name') ?? 'anh.jpg'); out.push({ file: new File([await x.blob()], name, { type: x.headers.get('content-type') ?? '', lastModified: Number(x.headers.get('x-mtime')) || undefined }), path: name }); await c.delete(r); } setQ({}, { replace: true }); if (out.length) void start(out); })();
  }, [q, setQ, start]);
  const run = current, c = run?.counts, total = run?.items.length ?? 0, fin = c ? c.done + c.duplicate + c.failed : 0, idle = run && !run.running;
  const guessed = idle ? run.items.filter((i) => i.state === 'done').map((i) => photos.get(i.photoId!)).filter((p) => p && p.takenGuessed) : [];
  const addFolder = async () => {
    try { const h = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'read', id: 'vtp' }); const f: SyncFolder = { id: uid(), name: h.name, handle: h, albumId: albumId || null, keepFolders: keep }; await saveFolders([...folders, f]); setFolders([...folders, f]); void pull(f, true); } catch { /* người dùng bấm hủy */ }
  };
  return (
    <div className="wrap page-pad">
      <h1 className="pb-6 text-[clamp(2.4rem,5.4vw,4.2rem)]">Thêm ảnh</h1>
      {mode === 'demo' && <p className="card mb-6 p-4">Ảnh thêm ở đây nằm trong kho minh họa. Muốn lưu lâu dài, hãy <Link to="/ca-nhan" className="underline">chuyển về album của nhà mình</Link> trước.</p>}
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid content-start gap-6">
          <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={async (e) => { e.preventDefault(); setOver(false); void start(await fromDrop(e.dataTransfer)); }} className="grid justify-items-center gap-5 px-6 py-[clamp(36px,8vh,84px)] text-center transition-colors" style={{ background: over ? 'color-mix(in srgb,var(--thread) 30%,var(--alt))' : 'var(--alt)', borderRadius: 'var(--r)', outline: '3px dashed color-mix(in srgb,var(--thread) 75%,transparent)', outlineOffset: -14 }}>
            <Icon n="image" size={44} /><div><p className="font-display text-3xl">{over ? 'Thả ra để thêm' : 'Kéo ảnh hoặc cả thư mục vào đây'}</p><p className="pt-2 text-soft">JPG, PNG, WEBP, HEIC, GIF, MP4, MOV. File gốc được giữ nguyên.</p></div>
            <div className="flex flex-wrap justify-center gap-3"><Btn kind="fill" icon="image" onClick={() => files.current?.click()}>Chọn ảnh</Btn><Btn icon="folder" className="hidden sm:inline-flex" onClick={() => dir.current?.click()}>Chọn thư mục</Btn><Btn icon="camera" className="sm:hidden" onClick={() => cam.current?.click()}>Chụp ảnh</Btn></div>
            <input ref={files} data-testid="file" type="file" multiple hidden accept="image/*,video/mp4,video/quicktime,.heic,.heif" onChange={(e) => { void start(fromInput(e.target.files!)); e.target.value = ''; }} /><input ref={dir} type="file" hidden multiple {...{ webkitdirectory: '' }} onChange={(e) => { void start(fromInput(e.target.files!)); e.target.value = ''; }} /><input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { void start(fromInput(e.target.files!)); e.target.value = ''; }} />
          </div>
          {run && <section className="card p-5" aria-label="Tiến độ">
            <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-lg">{run.running ? (run.paused ? 'Đang tạm dừng' : 'Đang đọc ảnh') : 'Đã xong'} {fin}/{total}</p><div className="flex gap-2">{run.running && <Btn sm onClick={() => (run.paused ? run.resume() : run.pause())}>{run.paused ? 'Tiếp tục' : 'Tạm dừng'}</Btn>}{run.running && <Btn sm onClick={() => run.stop()}>Dừng hẳn</Btn>}{idle && !!c?.failed && <Btn sm onClick={() => void run.retryFailed()}>Thử lại {c.failed} ảnh lỗi</Btn>}</div></div>
            <progress className="mt-3 h-2 w-full" style={{ accentColor: 'var(--accent)' }} max={total} value={fin} />
            <p className="pt-2 text-soft">{[c!.done && `${c!.done} ảnh mới`, c!.duplicate && `${c!.duplicate} ảnh trùng, không lưu thêm bản nào`, c!.failed && `${c!.failed} ảnh lỗi`].filter(Boolean).join(' · ')}</p>
            {c!.failed > 0 && <ul className="pt-2 text-sm">{run.items.filter((i) => i.state === 'failed').slice(0, 20).map((i, k) => <li key={k}><b className="font-semibold">{i.name}</b>: {i.error}</li>)}</ul>}
            <div className="mt-4 flex gap-1.5 overflow-x-auto noscroll">{run.items.filter((i) => i.photoId).slice(-24).reverse().map((i, k) => <button key={k} onClick={() => { const p = photos.get(i.photoId!); if (p) openPhoto(p, run.items.map((x) => photos.get(x.photoId ?? '')).filter((x) => !!x)); }} className="flex-none"><Img id={i.photoId} v="thumb" className="h-20 w-20 rounded object-cover" /></button>)}</div>
            {idle && c!.done > 0 && <div className="mt-4 flex flex-wrap gap-3">{albumId && <LinkBtn to={`/album/${albumId}`} kind="fill" icon="book">Mở album</LinkBtn>}<LinkBtn to="/dong-thoi-gian">Xem trên dòng thời gian</LinkBtn></div>}
          </section>}
          {guessed.length > 0 && <section className="card p-5"><h2 className="text-2xl">{guessed.length} ảnh có ngày chụp là phỏng đoán</h2><p className="pb-3 text-soft">Trong ảnh không ghi ngày chụp, ứng dụng đoán theo tên file, thư mục hoặc ngày sửa file. Bấm vào ảnh để sửa, hoặc xác nhận tất cả nếu đúng.</p><ul className="grid max-h-80 grid-cols-3 gap-3 overflow-auto sm:grid-cols-5">{guessed.slice(0, 60).map((p) => <li key={p!.id}><button className="block w-full text-left text-sm" onClick={() => openPhoto(p!, guessed as never)}><Img id={p!.id} v="thumb" className="aspect-square w-full rounded object-cover" />{fmtDate(p!.takenAt)}</button></li>)}</ul><Btn sm className="mt-4" onClick={async () => { await patchMany('photos', guessed.map((p) => [p!.id, { takenGuessed: false, takenSource: 'manual' }])); toast('Đã xác nhận ngày chụp'); re(); }}>Các ngày này đều đúng</Btn></section>}
        </div>
        <aside className="grid content-start gap-6">
          <div className="grid gap-3"><Field label="Đưa vào album"><select className="input" value={albumId} onChange={(e) => setAlbum(e.target.value)}><option value="">Chưa chọn, chỉ vào thư viện</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></Field><Btn sm icon="plus" onClick={() => setMake(true)}>Tạo album mới</Btn><Toggle label="Giữ cấu trúc thư mục" hint="Mỗi thư mục con thành một album con." on={keep} set={setKeep} /><Toggle label="Đọc vị trí GPS trong ảnh" hint="Dùng để gom sự kiện theo nơi chốn. Không bao giờ kèm trong bản chia sẻ." on={gps} set={(v) => { setGps(v); localStorage.setItem('vtp.gps', v ? '1' : '0'); }} /></div>
          {member && <section className="border-t border-line pt-5"><h2 className="text-2xl">Tải lên máy chủ</h2><p className="py-2 text-soft" role="status">{ups?.n ? `Còn ${ups.n} file, khoảng ${fmtBytes(ups.left)}` : 'Mọi ảnh đã lên máy chủ'}{ups?.bad ? ` · ${ups.bad} file lỗi` : ''}</p>
            {onMobileData() && <p className="pb-2 text-sm" style={{ color: 'var(--accent)' }}>Bạn đang dùng dữ liệu di động.{pol?.wifiOnly ? ' Ảnh sẽ chờ tới khi có Wi-Fi.' : ' Tải ảnh gốc có thể tốn nhiều dung lượng.'}</p>}
            <Toggle label="Chỉ tải lên bằng Wi-Fi" on={pol?.wifiOnly ?? true} set={async (v) => { if (!v && onMobileData() && !(await ask('Dùng dữ liệu di động?', `Còn khoảng ${fmtBytes(ups?.left ?? 0)} cần tải lên. Nhà mạng có thể tính phí.`, 'Dùng dữ liệu di động'))) return; await kvSet('uploadPolicy', { ...(await uploadPolicy()), wifiOnly: v }); void runUploads(); }} />
            <div className="flex gap-2 pt-1"><Btn sm onClick={async () => { const p = await uploadPolicy(); await kvSet('uploadPolicy', { ...p, paused: !p.paused }); if (p.paused) void runUploads(); }}>{pol?.paused ? 'Tiếp tục tải lên' : 'Tạm dừng tải lên'}</Btn>{!!ups?.bad && <Btn sm onClick={() => void retryUploads()}>Thử lại</Btn>}</div></section>}
          <section className="hidden border-t border-line pt-5 sm:block"><h2 className="text-2xl">Thư mục đồng bộ</h2>
            {folderApi() ? <><p className="py-2 text-soft">Chọn thư mục ảnh trên máy tính, ứng dụng sẽ tìm ảnh mới mỗi khi bạn bấm. Chỉ đọc, không sửa file nào.</p><ul className="grid gap-3 pb-3">{folders.map((f) => <li key={f.id} className="card flex items-center justify-between gap-2 p-3"><div className="min-w-0"><b className="block truncate font-semibold">{f.name}</b><span className="text-sm text-soft">{f.lastScan ? `Quét lúc ${new Date(f.lastScan).toLocaleString('vi-VN')}` : 'Chưa quét'}</span></div><div className="flex"><Btn sm kind="fill" onClick={() => void pull(f, true)}>Đồng bộ ngay</Btn><button className="icon-btn" aria-label={`Bỏ thư mục ${f.name}`} onClick={async () => { const n = folders.filter((x) => x.id !== f.id); await saveFolders(n); setFolders(n); }}><Icon n="close" size={18} /></button></div></li>)}</ul><Btn sm icon="folder" onClick={addFolder}>Thêm thư mục</Btn></> : <p className="py-2 text-soft">Trình duyệt này không cho ứng dụng nhớ thư mục. Hãy dùng Chrome hoặc Edge trên máy tính, hoặc bấm “Chọn thư mục” mỗi lần: ảnh đã có sẽ tự được bỏ qua.</p>}
            <p className="pt-3 text-sm text-soft">Muốn tự động cả khi đã đóng trình duyệt? <Link to="/huong-dan#sync-agent" className="underline">Cài VTP Sync Agent cho Windows</Link>.</p></section>
        </aside>
      </div>
      {make && <NewAlbum close={() => setMake(false)} done={(a) => setAlbum(a.id)} />}
    </div>
  );
}
