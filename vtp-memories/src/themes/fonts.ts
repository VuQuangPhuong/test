export const FONTS: Record<string, { name: string; css: string; cw: number; hand?: boolean }> = {
  playfair: { name: 'Playfair Display', css: '"Playfair Display", Georgia, serif', cw: 0.5 },
  lora: { name: 'Lora', css: 'Lora, Georgia, serif', cw: 0.5 },
  viet: { name: 'Be Vietnam Pro', css: '"Be Vietnam Pro", system-ui, sans-serif', cw: 0.54 },
  quick: { name: 'Quicksand', css: 'Quicksand, system-ui, sans-serif', cw: 0.53 },
  dancing: { name: 'Dancing Script', css: '"Dancing Script", cursive', cw: 0.42, hand: true },
  cormorant: { name: 'Cormorant Garamond', css: '"Cormorant Garamond", Georgia, serif', cw: 0.44 },
  patrick: { name: 'Patrick Hand', css: '"Patrick Hand", cursive', cw: 0.44, hand: true },
  mali: { name: 'Mali', css: 'Mali, cursive', cw: 0.55, hand: true },
  charm: { name: 'Charm', css: 'Charm, cursive', cw: 0.42, hand: true },
  oswald: { name: 'Oswald', css: 'Oswald, "Arial Narrow", sans-serif', cw: 0.43 },
  mono: { name: 'Space Mono', css: '"Space Mono", monospace', cw: 0.61 },
  yeseva: { name: 'Yeseva One', css: '"Yeseva One", Georgia, serif', cw: 0.56 },
  prata: { name: 'Prata', css: 'Prata, Georgia, serif', cw: 0.55 },
};
export const fontCss = (k: string) => FONTS[k]?.css ?? FONTS.viet!.css;

/** Ước lượng số dòng (đủ an toàn cho tiếng Việt) để tự chọn cỡ chữ không tràn khung. */
export function linesNeeded(text: string, font: string, size: number, w: number, ls = 0, upper = false): number {
  const cw = (FONTS[font]?.cw ?? 0.52) * (upper ? 1.24 : 1) * size + ls;
  let lines = 0;
  for (const para of text.split('\n')) {
    let x = 0; lines++;
    for (const word of para.split(' ')) {
      const ww = word.length * cw;
      if (x > 0 && x + ww > w) { lines++; x = 0; }
      x += ww + cw * 0.55;
    }
  }
  return lines;
}
export function fitSize(text: string, font: string, w: number, h: number, max: number, min = 16, lh = 1.2, ls = 0, upper = false): number {
  const cw = (FONTS[font]?.cw ?? 0.52) * (upper ? 1.24 : 1);
  const longest = Math.max(1, ...text.split(/\s+/).map((x) => x.length));
  for (let s = max; s > min; s -= 1) {
    if (longest * (cw * s + ls) <= w && linesNeeded(text, font, s, w, ls, upper) * s * lh <= h) return s;
  }
  return min;
}
