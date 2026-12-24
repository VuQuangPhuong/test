import { useState } from 'react';
import { create, createMany, newAlbum } from '@/data/repo';
import { switchMode } from '@/data/db';
import { useCloud } from '@/data/cloud';
import { Btn, Field } from '@/ui/kit';
import { Mark } from '@/ui/Logo';
import { CloudPanel } from './Cloud';

/** 16 nhóm album ban đầu; tên con lấy từ hồ sơ riêng tư. */
export async function seedAlbums(o: { child: string; birth: string; ba: string; me: string }) {
  const c = o.child ? await create('children', { name: o.child, birthDate: o.birth }) : null;
  const L: [string, string, string[]?, object?][] = [['Chuyện tình của Ba và Mẹ', 'love-story'], ['Ngày chung đôi', 'chung-doi'], ['Hành trình đón con', 'welcome'], [`${o.child || 'Con'} – Hành trình khôn lớn`, 'khon-lon', [], { childId: c?.id ?? null, favorite: true }], ['Gia đình nhỏ', 'little-family'], ['Đại gia đình bên Nội', 'legacy', ['đại gia đình']], ['Đại gia đình bên Ngoại', 'noi-de-ve', ['đại gia đình']], ['Những chuyến đi', 'noi-da-qua', ['du lịch'], { kind: 'collection' }], ['Sinh nhật', 'first-birthday'], ['Tết và ngày lễ', 'tet', ['lễ tết']], ['Những khoảnh khắc đời thường', 'binh-yen'], ['Album cá nhân của Ba', 'con-gai-ba'], ['Album cá nhân của Mẹ', 'home-sweet-home'], ['Những bức ảnh yêu thích', 'little-moments'], ['Kỷ niệm đặc biệt', 'family-forever'], ['Album riêng tư', 'wedding-memories', [], { hidden: true }]];
  await createMany('albums', L.map(([title, templateId, tags, x], i) => newAlbum({ title, templateId, tags: tags ?? [], order: i + 1, ...x })));
  await createMany('people', [o.ba || 'Ba', o.me || 'Mẹ', ...(o.child ? [o.child] : [])].map((name) => ({ name })));
}
export default function Welcome({ locked }: { locked: boolean }) {
  const [step, setStep] = useState<'start' | 'new' | 'join'>(locked ? 'join' : 'start'), [f, setF] = useState({ child: '', birth: '', ba: 'Ba', me: 'Mẹ' }), session = useCloud((s) => s.session);
  return (
    <main className="grid min-h-[100dvh] content-center px-6 py-14"><div className="mx-auto grid w-full max-w-2xl gap-6"><Mark size={74} />
      {step === 'start' && <><h1 className="text-[clamp(3rem,9vw,5.6rem)] italic">Chuyện nhà mình</h1><hr className="thread stitch w-56" /><p className="text-xl leading-relaxed text-soft">Lưu giữ từng khoảnh khắc, kể lại cả một hành trình.</p><div className="grid gap-3 pt-4 sm:flex sm:flex-wrap"><Btn kind="fill" onClick={() => setStep('new')}>Bắt đầu cuốn album</Btn><Btn onClick={() => setStep('join')}>Đăng nhập vào gia đình</Btn><Btn kind="ghost" onClick={() => switchMode('demo')}>Xem thử với tranh minh họa</Btn></div></>}
      {step === 'new' && <form className="grid gap-5" onSubmit={async (e) => { e.preventDefault(); await seedAlbums(f); localStorage.setItem('vtp.welcomed', '1'); }}><h1 className="text-5xl">Nhà mình có ai?</h1><p className="text-soft">Thông tin này nằm trên máy của bạn, sửa lại lúc nào cũng được.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Gọi Ba là"><input className="input" value={f.ba} onChange={(e) => setF({ ...f, ba: e.target.value })} /></Field><Field label="Gọi Mẹ là"><input className="input" value={f.me} onChange={(e) => setF({ ...f, me: e.target.value })} /></Field><Field label="Tên con" hint="Để trống nếu chưa muốn nhập."><input className="input" value={f.child} onChange={(e) => setF({ ...f, child: e.target.value })} /></Field><Field label="Ngày sinh của con"><input className="input" type="date" value={f.birth} onChange={(e) => setF({ ...f, birth: e.target.value })} /></Field></div><div className="flex flex-wrap gap-3"><button className="btn btn-fill">Tạo sẵn 16 album</button><Btn onClick={() => { localStorage.setItem('vtp.welcomed', '1'); location.reload(); }}>Bắt đầu từ trang trắng</Btn><Btn kind="ghost" onClick={() => setStep('start')}>Quay lại</Btn></div></form>}
      {step === 'join' && <><h1 className="text-5xl">{session ? 'Chờ chủ sở hữu mời' : 'Vào album gia đình'}</h1><CloudPanel compact />{!locked && <div><Btn kind="ghost" onClick={() => setStep('start')}>Quay lại</Btn></div>}</>}
      </div></main>
  );
}
