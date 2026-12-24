import { useState } from 'react';
import type { Album } from '@/core/types';
import { albumZip, bookPdf, htmlZip, journalText, pinAlbum } from '@/data/exporter';
import { pagesOf } from '@/data/books';
import { useLib } from '@/data/lib';
import { ask, Btn, download, Field, fileSafe, fmtBytes, Sheet, toast, Toggle } from '@/ui/kit';

export function ExportSheet({ a, close }: { a: Album; close: () => void }) {
  const [p, setP] = useState<{ d: number; t: number; w?: string } | null>(null), [bleed, setBleed] = useState(true), [dpi, setDpi] = useState(300);
  const albums = useLib((s) => s.albums), [more, setMore] = useState<string[]>([a.id]);
  const run = async (f: (on: (d: number, t: number, w?: string) => void) => Promise<void>) => { setP({ d: 0, t: 1 }); try { await f((d, t, w) => setP({ d, t, w })); } catch (e) { toast(e instanceof Error ? e.message : 'Chưa xuất được', { bad: true }); } finally { setP(null); } };
  const name = fileSafe(a.title);
  return (
    <Sheet open close={() => !p && close()} title="Tải về và in sách">
      {p ? <div className="grid gap-4 py-10 text-center" role="status"><p>{p.w ?? 'Đang chuẩn bị'}… {p.d}/{p.t}</p><progress className="w-full" max={p.t} value={p.d} /></div> : (
        <div className="grid gap-7">
          <section><h3 className="text-xl">Photobook PDF để in</h3><p className="text-soft">Khổ 20 × 25 cm, {pagesOf(a).length} trang.</p><Toggle label="Chừa 3 mm để xén" hint="Hầu hết nhà in cần phần này. Hãy hỏi nhà in trước khi gửi." on={bleed} set={setBleed} /><div className="flex items-end gap-3"><Field label="Độ nét"><select className="input" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}><option value={300}>300 dpi, để in</option><option value={150}>150 dpi, xem trên máy</option></select></Field><Btn kind="fill" onClick={() => run(async (on) => download(await bookPdf(pagesOf(a), { dpi, bleed, title: a.title }, on), `${name}.pdf`))}>Tạo PDF</Btn></div></section>
          <section><h3 className="pb-2 text-xl">Album dạng file ZIP</h3><div className="flex flex-wrap gap-2"><Btn onClick={() => run(async (on) => download(await albumZip(a, true, on), `${name} - ảnh gốc.zip`))}>Ảnh gốc và nhật ký</Btn><Btn onClick={() => run(async (on) => download(await albumZip(a, false, on), `${name}.zip`))}>Ảnh gọn, không kèm GPS</Btn><Btn onClick={() => download(new Blob(['﻿' + journalText(a)], { type: 'text/plain;charset=utf-8' }), `${name} - nhật ký.txt`)}>Chỉ nhật ký</Btn></div></section>
          <section><h3 className="text-xl">Album HTML xem không cần mạng</h3><p className="pb-2 text-soft">Mở được trên mọi máy, kể cả sau này không còn ứng dụng.</p><details className="pb-3"><summary className="cursor-pointer">Chọn album ({more.length})</summary><div className="grid max-h-52 gap-1 overflow-auto py-2">{albums.map((x) => <label key={x.id} className="flex items-center gap-3 py-1"><input type="checkbox" className="h-5 w-5" checked={more.includes(x.id)} onChange={(e) => setMore(e.target.checked ? [...more, x.id] : more.filter((q) => q !== x.id))} />{x.title}</label>)}</div></details><Btn disabled={!more.length} onClick={async () => { if (await ask('Tạo bộ HTML không khóa?', 'Bộ file này không có mật khẩu. Ai cầm file đều xem được toàn bộ ảnh bên trong, hãy cân nhắc trước khi gửi cho người khác.', 'Tôi hiểu, tạo file')) await run(async (on) => download(await htmlZip(albums.filter((x) => more.includes(x.id)), on), `${more.length > 1 ? 'Chuyện nhà mình' : name} - HTML.zip`)); }}>Tạo album HTML</Btn></section>
          <section><h3 className="text-xl">Xem khi không có mạng</h3><p className="pb-2 text-soft">Tải ảnh của album về chính ứng dụng trên máy này.</p><Btn icon="down" onClick={() => run(async (on) => { const b = await pinAlbum(a.id, on); toast(`Đã có sẵn trên máy (${fmtBytes(b)})`); })}>Tải album về máy</Btn></section>
        </div>
      )}
    </Sheet>
  );
}
