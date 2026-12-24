import type { ReactNode } from 'react';
import type { Photo } from '@/core/types';
import { ratio } from '@/core/types';
import type { Skin } from '@/ui/prefs';
import { Img } from '@/ui/media';
import { stickerSvg } from '@/themes/stickers';

const QUOTE = ['Mỗi bức ảnh là một câu chuyện.', 'Mỗi câu chuyện là một phần của gia đình.'];
const St = ({ n, a, b, s, style }: { n: string; a: string; b?: string; s: number; style: React.CSSProperties }) => <svg viewBox="0 0 100 100" width={s} height={s} className="absolute" style={style} aria-hidden dangerouslySetInnerHTML={{ __html: stickerSvg(n, a, b) }} />;

/** Ba phương án trang mở đầu: khác nhau ở bố cục và chất liệu, không chỉ ở màu. */
export function Hero({ skin, photo, side, actions, h = '100svh' }: { skin: Skin; photo?: Photo; side: Photo[]; actions: ReactNode; h?: string }) {
  const pos = photo ? { objectPosition: `${photo.focalX * 100}% ${photo.focalY * 100}%` } : undefined;
  if (skin === 'luxe') return (
    <section className="relative overflow-hidden bg-[#1d1814]" style={{ height: h, minHeight: 520 }}>
      <Img id={photo?.id} v="uhd" eager className="settle absolute inset-0 h-full w-full object-cover" style={pos} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-black/20" />
      <div className="hero-cap absolute inset-x-0 bottom-0 mx-auto grid max-w-[1240px] justify-items-center px-6 pb-[max(calc(var(--nav)+48px),9vh)] text-center text-[#FFFDF9]">
        <h1 className="text-[clamp(3rem,8.6vw,7rem)] leading-[.98]">Chuyện nhà mình</h1>
        <span className="my-6 h-px w-14 bg-[#C6A96B]" /><p className="max-w-md text-lg opacity-95">{QUOTE[0]}<br />{QUOTE[1]}</p><div className="mt-8 flex flex-wrap justify-center gap-3">{actions}</div>
      </div>
    </section>
  );
  if (skin === 'scrap') return (
    <section className="relative overflow-hidden" style={{ minHeight: h, background: 'var(--bg)' }}>
      <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-6 pb-[calc(var(--nav)+40px)] pt-28 md:min-h-[inherit] md:grid-cols-[1.15fr_1fr]" style={{ minHeight: 'inherit' }}>
        <div className="relative mx-auto w-full max-w-[640px]">
          <div className="relative rotate-[-2.4deg] bg-[#FFFEFA] p-[3.5%] pb-[12%] shadow-book"><Img id={photo?.id} v="fhd" eager className="block w-full object-cover" style={{ ...pos, aspectRatio: photo ? String(Math.max(0.9, ratio(photo))) : '3/2' }} /></div>
          {side[0] && <div className="absolute -bottom-[14%] -right-[3%] w-[36%] rotate-6 bg-[#FFFEFA] p-[1.6%] pb-[5%] shadow-book"><Img id={side[0].id} v="preview" className="block aspect-square w-full object-cover" /></div>}
          <div className="absolute -top-4 left-[38%] h-9 w-32 rotate-[-4deg] bg-[#E8C9C1]/85" /><St n="daisy" a="#FFFDF7" b="#E9B44C" s={92} style={{ left: -26, bottom: -28, transform: 'rotate(-12deg)' }} />
        </div>
        <div className="relative pt-10 md:pt-0">
          <h1 className="text-[clamp(3.4rem,8.4vw,6.6rem)] leading-[.92]">Chuyện<br />nhà mình</h1><St n="scribble" a="#C4574B" s={260} style={{ left: -6, top: 'calc(100% - 330px)', opacity: 0 }} />
          <p className="mt-6 max-w-sm font-display text-2xl leading-snug">{QUOTE[0]} {QUOTE[1]}</p><div className="mt-8 flex flex-wrap gap-3">{actions}</div>
          <St n="heart" a="#C4574B" s={54} style={{ right: 6, top: 0, transform: 'rotate(14deg)' }} />
        </div>
      </div>
    </section>
  );
  return (
    <section className="relative" style={{ background: 'var(--bg)' }}>
      <div className="relative overflow-hidden" style={{ height: `calc(${h} - 120px)`, minHeight: 430 }}>
        <Img id={photo?.id} v="uhd" eager className="settle absolute inset-0 h-full w-full object-cover" style={pos} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/10" />
      </div>
      {/* Trang sách đè lên ảnh, khâu lại bằng một đường chỉ. */}
      <div className="relative mx-auto -mt-28 max-w-[1240px] px-[clamp(14px,4vw,48px)]">
        <div className="relative bg-paper px-[clamp(22px,5vw,72px)] pb-8 pt-9 shadow-[0_-18px_50px_-24px_rgba(50,30,15,.45)]" style={{ borderRadius: 'var(--r) var(--r) 0 0' }}>
          <hr className="thread stitch absolute inset-x-[clamp(22px,5vw,72px)] top-4" />
          <div className="grid items-end gap-6 lg:grid-cols-[auto_1fr] lg:gap-12">
            <h1 className="text-[clamp(2.9rem,4.9vw,5rem)] italic leading-[1.08] lg:whitespace-nowrap">Chuyện nhà mình</h1>
            <div><p className="text-lg leading-relaxed text-soft">{QUOTE[0]}<br />{QUOTE[1]}</p><div className="mt-4 flex flex-wrap gap-3 lg:flex-nowrap">{actions}</div></div>
          </div>
        </div>
      </div>
    </section>
  );
}
