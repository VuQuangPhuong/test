// Sticker vẽ riêng (chủ đề Việt Nam, gia đình) và danh mục Fluent nạp từ vendor/stickers.json.

const star = (cx, cy, r, fill = '#ffde00') => {
  let p = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .382 : r;
    p += `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)} `;
  }
  return `<polygon points="${p}" fill="${fill}"/>`;
};
const flower = (x, y, r, c = '#ffc814', d = '#f0a500') => {
  let s = '';
  for (let i = 0; i < 5; i++) s += `<ellipse cx="${x}" cy="${y - r * .62}" rx="${r * .42}" ry="${r * .52}" fill="${c}" transform="rotate(${i * 72} ${x} ${y})"/>`;
  return s + `<circle cx="${x}" cy="${y}" r="${r * .3}" fill="${d}"/><circle cx="${x}" cy="${y}" r="${r * .13}" fill="#a8371a"/>`;
};
const cat = (x, body, blush, flip) => `<g transform="translate(${x} 0)${flip ? ' scale(-1 1)' : ''}">
  <path d="M-34 96C-40 62-34 44 0 44s40 18 34 52c-3 16-12 20-34 20s-31-4-34-20z" fill="${body}" stroke="#4a3732" stroke-width="3"/>
  <path d="M-42 34 -40 4 -20 14C-8 9 8 9 20 14L40 4l2 30c4 22-12 36-42 36S-46 56-42 34z" fill="${body}" stroke="#4a3732" stroke-width="3" stroke-linejoin="round"/>
  <path d="M-36 12l1 12 9-6zM36 12l-1 12-9-6z" fill="${blush}"/>
  <path d="M-22 38q6-7 12 0M10 38q6-7 12 0" fill="none" stroke="#4a3732" stroke-width="3" stroke-linecap="round"/>
  <ellipse cx="-25" cy="47" rx="7" ry="4" fill="${blush}"/><ellipse cx="25" cy="47" rx="7" ry="4" fill="${blush}"/>
  <path d="M-5 46q2.500 4 5 0q2.500 4 5 0" fill="none" stroke="#4a3732" stroke-width="2.500" stroke-linecap="round"/></g>`;
const heart = (x, y, s, c) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 8C-14-2-9-13-2-9L0-7 2-9C9-13 14-2 0 8z" fill="${c}"/>`;
const wave = 'M12 22C40 6 62 34 92 20 112 11 126 12 140 18L132 96C114 88 98 92 84 98 58 109 36 84 4 100z';

export const OWN = [
  { id: 'vn-flag', name: 'Cờ Việt Nam bay', w: 150, h: 112, svg: `<defs><linearGradient id="g"><stop offset="0" stop-color="#c90d14"/><stop offset=".28" stop-color="#f0252a"/><stop offset=".55" stop-color="#c70c13"/><stop offset=".8" stop-color="#ee2328"/><stop offset="1" stop-color="#cf1118"/></linearGradient></defs><path d="${wave}" fill="url(#g)"/><g transform="rotate(5 74 57)">${star(74, 58, 27)}</g>` },
  { id: 'vn-flags', name: 'Hai lá cờ chéo', w: 170, h: 130, svg: `<path d="M40 14 104 124M130 14 66 124" stroke="#b9b9b9" stroke-width="4" stroke-linecap="round"/><g transform="rotate(-27 44 44)"><path d="M10 20C28 12 40 26 72 18L72 64C44 72 30 58 10 66z" fill="#e3161c"/>${star(41, 43, 15)}</g><g transform="rotate(27 126 44)"><path d="M98 18C130 26 142 12 160 20L160 66C140 58 126 72 98 64z" fill="#e3161c"/>${star(129, 43, 15)}</g>` },
  { id: 'vn-brush', name: 'Cờ nét cọ', w: 180, h: 104, svg: `<path d="M10 14 40 8 38 13 96 6 92 11 168 9 160 18 176 22 163 30 179 41 166 47 178 60 164 63 174 76 158 79 168 92 120 90 124 97 66 92 70 99 18 95 28 88 4 82 16 74 2 62 15 55 3 43 14 37 1 27 16 22z" fill="#da0f16"/><path d="M12 30H60M8 70H50M130 26H170M126 74H168" stroke="#b50a10" stroke-width="3" stroke-linecap="round" opacity=".6"/>${star(90, 53, 30)}` },
  { id: 'non-la', name: 'Nón lá', w: 160, h: 104, svg: `<path d="M34 76Q30 100 50 102M126 76Q130 100 110 102" fill="none" stroke="#e8475b" stroke-width="7" stroke-linecap="round"/><path d="M80 6 154 74Q120 92 80 92T6 74z" fill="#ecc98a"/><path d="M80 6 154 74Q135 84 108 89z" fill="#d6aa62"/><g fill="none" stroke="#b98a45" stroke-width="1.600"><path d="M66 19Q80 25 94 19M52 32Q80 43 108 32M38 45Q80 61 122 45M23 59Q80 80 137 59M80 6V92M80 6 50 89M80 6 110 89M80 6 24 82M80 6 136 82"/></g>` },
  { id: 'mai-branch', name: 'Cành mai', w: 200, h: 120, svg: `<g fill="none" stroke="#6b3f22" stroke-linecap="round"><path d="M2 100C40 96 66 78 96 66S156 44 194 14" stroke-width="7"/><path d="M62 82C76 92 90 100 116 102M112 58C116 40 112 28 104 16M148 42C160 50 172 54 188 54" stroke-width="4"/></g><g fill="#5fa62d"><ellipse cx="44" cy="80" rx="12" ry="5" transform="rotate(-50 44 80)"/><ellipse cx="136" cy="70" rx="12" ry="5" transform="rotate(40 136 70)"/><ellipse cx="172" cy="18" rx="11" ry="5" transform="rotate(-70 172 18)"/></g>${flower(70, 66, 21)}${flower(112, 98, 19)}${flower(104, 20, 19)}${flower(142, 40, 22)}${flower(184, 56, 16)}<circle cx="192" cy="16" r="7" fill="#ffc814"/><circle cx="28" cy="92" r="6" fill="#ffc814"/>` },
  { id: 'mai', name: 'Hoa mai', w: 100, h: 100, svg: flower(50, 52, 46) },
  { id: 'dao', name: 'Hoa đào', w: 100, h: 100, svg: flower(50, 52, 46, '#ff8fb1', '#ffd34d') },
  { id: 'lantern', name: 'Dây lồng đèn Tết', w: 170, h: 140, svg: `<path d="M4 8Q85 34 166 8" fill="none" stroke="#7a1230" stroke-width="3"/>${[[34, 16, 1], [85, 22, 1.25], [136, 16, 1]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-2V10" stroke="#7a1230" stroke-width="2"/><rect x="-10" y="9" width="20" height="6" rx="2" fill="#f6b61c"/><ellipse cy="34" rx="25" ry="20" fill="#e0202a"/><path d="M0 14Q-22 34 0 54Q22 34 0 14M-12 16Q-32 34-12 52M12 16Q32 34 12 52" fill="none" stroke="#ff7a5c" stroke-width="2"/><rect x="-10" y="53" width="20" height="6" rx="2" fill="#f6b61c"/><path d="M-5 59V80M0 59V85M5 59V80" stroke="#f6b61c" stroke-width="2.500"/></g>`).join('')}` },
  { id: 'banh-chung', name: 'Bánh chưng', w: 120, h: 116, svg: `<rect x="8" y="10" width="104" height="98" rx="13" fill="#2f7d32"/><rect x="8" y="10" width="104" height="40" rx="13" fill="#46994a"/><path d="M14 88 106 28M14 60 80 14M44 106 108 64" stroke="#256628" stroke-width="2" opacity=".6"/><path d="M42 10V108M78 10V108M8 42H112M8 76H112" stroke="#f1dca4" stroke-width="6"/><path d="M60 59q-22-24-26-4t26 4q22-24 26-4t-26 4" fill="none" stroke="#e0202a" stroke-width="6"/><circle cx="60" cy="59" r="7" fill="#e0202a"/>` },
  { id: 'horse-gold', name: 'Ngựa ôm vàng', w: 150, h: 160, svg: `<path d="M118 118c26-6 30 20 14 26 4-12-6-14-14-10z" fill="#7a3f1d"/><path d="M42 112c0-24 66-24 66 0l4 32c0 12-74 12-74 0z" fill="#e08a45"/><path d="M36 46C30 18 34 8 44 10l14 18h34l14-18c10-2 14 8 8 36 10 26 0 56-39 56S26 72 36 46z" fill="#e99a55"/><path d="M40 16l5 16 9-6zM110 16l-5 16-9-6z" fill="#ffc7b0"/><path d="M58 24q17-12 34 0l-6 22q-4-10-11-8 1 10-9 13 3-9-6-10z" fill="#7a3f1d"/><path d="M52 26q23-20 46 0z" fill="#d81f2a"/><path d="M50 26q25-7 50 0l-1 6q-24-7-48 0z" fill="#ffc42e"/><circle cx="75" cy="11" r="5" fill="#ffc42e"/><circle cx="54" cy="58" r="8" fill="#3b2015"/><circle cx="96" cy="58" r="8" fill="#3b2015"/><circle cx="57" cy="55" r="3" fill="#fff"/><circle cx="99" cy="55" r="3" fill="#fff"/><ellipse cx="75" cy="80" rx="27" ry="17" fill="#ffd9b0"/><path d="M66 82q9 9 18 0" fill="none" stroke="#7a3f1d" stroke-width="3" stroke-linecap="round"/><circle cx="67" cy="74" r="2" fill="#7a3f1d"/><circle cx="83" cy="74" r="2" fill="#7a3f1d"/><ellipse cx="41" cy="72" rx="8" ry="5" fill="#ff9c86"/><ellipse cx="109" cy="72" rx="8" ry="5" fill="#ff9c86"/><path d="M44 114q8 5 14 1 17-20 34 0 6 4 14-1-3 25-31 25t-31-25z" fill="#ffc42e" stroke="#e39a10" stroke-width="2.500"/><ellipse cx="42" cy="146" rx="17" ry="10" fill="#7a3f1d"/><ellipse cx="108" cy="146" rx="17" ry="10" fill="#7a3f1d"/><circle cx="42" cy="124" r="9" fill="#e08a45"/><circle cx="108" cy="124" r="9" fill="#e08a45"/>` },
  { id: 'cats', name: 'Đôi mèo', w: 180, h: 140, svg: `${heart(90, 14, 1.3, '#ff5470')}${heart(112, 22, .7, '#ff8fa3')}<g transform="translate(0 20)">${cat(56, '#b9aea9', '#ff9fb0')}${cat(122, '#fffaf5', '#ffb3bf', true)}</g>` },
  { id: 'cat-love', name: 'Mèo tặng tim', w: 120, h: 140, svg: `<g transform="translate(60 20)">${cat(0, '#ffd9a0', '#ff9f8f')}</g>${heart(60, 104, 2.300, '#ff3d5e')}` },
  { id: 'dog-ok', name: 'Cún cười', w: 130, h: 130, svg: `<path d="M22 40C2 44 2 92 18 98 30 98 32 70 30 50zM108 40c20 4 20 52 4 58-12 0-14-28-12-48z" fill="#a9824f"/><path d="M24 62C24 22 42 10 65 10s41 12 41 52-14 58-41 58S24 102 24 62z" fill="#e2c190"/><circle cx="48" cy="50" r="13" fill="#fff"/><circle cx="82" cy="50" r="13" fill="#fff"/><circle cx="51" cy="52" r="7" fill="#2a1c14"/><circle cx="79" cy="52" r="7" fill="#2a1c14"/><circle cx="53" cy="49" r="2.500" fill="#fff"/><circle cx="81" cy="49" r="2.500" fill="#fff"/><ellipse cx="65" cy="70" rx="9" ry="6" fill="#2a1c14"/><path d="M38 80Q65 92 92 80 88 110 65 110T38 80z" fill="#8a1f2b"/><path d="M41 82Q65 92 89 82L87 88Q65 97 43 88z" fill="#fff"/><ellipse cx="65" cy="104" rx="13" ry="6" fill="#ff7f8f"/>` },
  { id: 'turbine', name: 'Tua bin gió', w: 130, h: 180, svg: `<path d="M61 62h8l5 106H56z" fill="#eef3f7"/><path d="M65 62h4l5 106h-9z" fill="#c9d6e0"/><ellipse cx="65" cy="170" rx="36" ry="7" fill="#63b53c"/><g fill="#fff" stroke="#c9d6e0" stroke-width="1.500">${[8, 128, 248].map(a => `<path transform="rotate(${a} 65 58)" d="M62 56Q58 24 64 2 72 26 69 56z"/>`).join('')}</g><circle cx="65" cy="58" r="7" fill="#dbe5ec" stroke="#b7c6d2"/>` },
  { id: 'solar', name: 'Pin mặt trời', w: 150, h: 130, svg: `<circle cx="118" cy="28" r="17" fill="#ffc42e"/><path d="M118 2v6M118 48v6M92 28h6M138 28h6M100 10l4 4M136 10l-4 4M136 46l-4-4" stroke="#ffc42e" stroke-width="4" stroke-linecap="round"/><path d="M68 92V120M46 122H90" stroke="#8a99a6" stroke-width="7" stroke-linecap="round"/><path d="M30 42H108L128 96H8z" fill="#1c5fae" stroke="#dfe8f0" stroke-width="4"/><path d="M50 42 38 96M69 42 68 96M89 42 98 96M23 60H115M16 78H121" stroke="#9cc4ec" stroke-width="2.500"/>` },
  { id: 'pickleball', name: 'Pickleball', w: 150, h: 150, svg: `<g transform="rotate(35 70 70)"><rect x="60" y="98" width="20" height="48" rx="7" fill="#22b07d"/><path d="M34 26Q34 8 52 8H88Q106 8 106 26V74Q106 90 92 96L82 102H58L48 96Q34 90 34 74z" fill="#20242b"/><path d="M44 28Q44 18 54 18H86Q96 18 96 28V72Q96 82 86 86L80 90H60L54 86Q44 82 44 72z" fill="none" stroke="#22d39a" stroke-width="3"/></g><circle cx="110" cy="102" r="27" fill="#ffd21f"/><g fill="#c98f00"><circle cx="110" cy="102" r="4.500"/><circle cx="98" cy="94" r="4"/><circle cx="122" cy="94" r="4"/><circle cx="99" cy="112" r="4"/><circle cx="121" cy="112" r="4"/><circle cx="110" cy="85" r="3.500"/><circle cx="110" cy="119" r="3.500"/></g>` },
  { id: 'baby-feet', name: 'Bàn chân bé', w: 130, h: 110, svg: `${[[36, -10], [94, 10]].map(([x, r]) => `<g transform="translate(${x} 60) rotate(${r})" fill="#ff9db4"><path d="M-17-6C-17-26 17-26 17-6 17 8 11 12 12 28 12 44-12 44-12 28-11 12-17 8-17-6z"/><circle cx="${r < 0 ? 12 : -12}" cy="-34" r="8"/><circle cx="${r < 0 ? -1 : 1}" cy="-37" r="5.500"/><circle cx="${r < 0 ? -11 : 11}" cy="-33" r="4.800"/><circle cx="${r < 0 ? -19 : 19}" cy="-26" r="4.200"/></g>`).join('')}${heart(65, 96, 1, '#ff5470')}` },
  { id: 'hearts', name: 'Chùm tim', w: 130, h: 90, svg: heart(44, 48, 3.200, '#ff4867') + heart(94, 32, 2, '#ff8fa3') + heart(102, 70, 1.300, '#ffb3bf') },
  { id: 'tape', name: 'Băng dính giấy', w: 160, h: 44, svg: `<path d="M6 4 154 2 158 10 153 16 158 23 153 30 157 40 5 42 2 34 7 27 2 20 7 12z" fill="#ffd97a" opacity=".86"/><g fill="#fff" opacity=".7">${[22, 50, 78, 106, 134].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 14 : 29}" r="5"/>`).join('')}</g>` }
].map(s => ({ ...s, cat: 'Việt Nam & gia đình' }));

// Gợi ý theo chủ đề: khóa là mã chủ đề, phần tử là id sticker.
export const THEMES = {
  auto: { name: 'Tự chọn theo ngày chụp' },
  love: { name: 'Vợ chồng, yêu thương', s: ['cats', 'hearts', 'love-letter', 'house-with-garden', 'rose'] },
  tet: { name: 'Tết', s: ['mai-branch', 'horse-gold', 'red-envelope', 'lantern', 'banh-chung'] },
  baby: { name: 'Em bé', s: ['baby-feet', 'baby-bottle', 'teddy-bear', 'cat-love', 'baby'] },
  run: { name: 'Chạy bộ, thể thao', s: ['man-running', 'sports-medal', 'vn-flag', 'running-shoe', 'chequered-flag'] },
  travel: { name: 'Du lịch', s: ['non-la', 'camera-with-flash', 'vn-flags', 'sun-with-face', 'round-pushpin'] },
  work: { name: 'Công việc, dự án', s: ['turbine', 'rescue-workers-helmet', 'vn-flag', 'solar', 'handshake'] },
  study: { name: 'Học tập', s: ['books', 'graduation-cap', 'vn-flags', 'hundred-points'] },
  party: { name: 'Sinh nhật, tiệc', s: ['birthday-cake', 'balloon', 'party-popper', 'clinking-beer-mugs'] },
  national: { name: 'Cờ Việt Nam', s: ['vn-flag', 'vn-flags', 'vn-brush', 'star'] },
  none: { name: 'Không gắn sticker', s: [] }
};

const TET = ['2015-02-19', '2016-02-08', '2017-01-28', '2018-02-16', '2019-02-05', '2020-01-25', '2021-02-12', '2022-02-01', '2023-01-22', '2024-02-10', '2025-01-29', '2026-02-17', '2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03'];
export function themeOf(date) {
  if (!date) return 'love';
  const [y, m, d] = date.split('-').map(Number), t = Date.UTC(y, m - 1, d);
  const near = TET.find(x => x.startsWith(y + '-'));
  if (near) { const n = (t - Date.parse(near)) / 864e5; if (n >= -12 && n <= 12) return 'tet'; }
  if ((m === 9 && d <= 3) || (m === 4 && d === 30)) return 'national';
  return 'love';
}

const wrap = (s, w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 6}" height="${h * 6}" viewBox="0 0 ${w} ${h}">${s}</svg>`;
export const catalog = new Map(OWN.map(s => [s.id, { ...s, svg: wrap(s.svg, s.w, s.h) }]));
export async function loadCatalog() {
  const list = await (await fetch('vendor/stickers.json')).json();
  for (const s of list) catalog.set(s.id, { ...s, w: 32, h: 32, svg: wrap(s.svg, 32, 32).replace('width="192" height="192"', 'width="640" height="640"') });
}

// Hai cảnh vẽ minh họa cho lần mở đầu tiên (không phải ảnh thật).
const blades = (x, y, r, a) => `<path d="M${x - r * .03} ${y}h${r * .06}l${r * .05} ${r * 2.2}h${-r * .16}z" fill="#f4f8fb"/>` + [a, a + 120, a + 240].map(q => `<path transform="rotate(${q} ${x} ${y})" d="M${x - r * .035} ${y}Q${x - r * .08} ${y - r * .6} ${x} ${y - r}Q${x + r * .07} ${y - r * .5} ${x + r * .035} ${y}z" fill="#fff"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${r * .06}" fill="#dfe9f0"/>`;
export const SCENES = [
  { name: 'Ảnh vẽ mẫu 1', w: 1500, h: 2000, svg: `<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#3f8fe0"/><stop offset="1" stop-color="#d4ecfb"/></linearGradient><linearGradient id="f" x2="0" y2="1"><stop stop-color="#a5cf3d"/><stop offset="1" stop-color="#3f8a1f"/></linearGradient></defs><rect width="1500" height="2000" fill="url(#s)"/><g fill="#fff" opacity=".92"><path d="M120 520c0-70 90-100 140-60 30-90 190-90 210 0 80-20 130 50 90 100H150c-20 0-30-20-30-40z"/><path d="M930 760c0-60 80-90 130-50 40-80 170-70 190 10 70-10 110 40 80 90H960c-20 0-30-20-30-50z"/></g><path d="M0 1130 210 860 330 960 520 790 800 1070 1010 960 1500 1160V1300H0z" fill="#6f95ab"/><path d="M520 790 800 1070 640 1040 560 930 470 960 400 900z" fill="#8fb1c3"/><path d="M0 1200Q400 1090 800 1170T1500 1140V1320H0z" fill="#3d7a3a"/>${blades(1080, 420, 390, 14)}${blades(330, 700, 260, 40)}${blades(690, 900, 140, 75)}<path d="M0 1240Q700 1180 1500 1250V2000H0z" fill="url(#f)"/><g stroke="#e8f29a" stroke-width="9" opacity=".5" fill="none"><path d="M750 1235 120 2000M750 1235 560 2000M750 1235 980 2000M750 1235 1420 2000"/></g><path d="M0 1400Q700 1330 1500 1420" stroke="#d9c79a" stroke-width="26" fill="none"/>` },
  { name: 'Ảnh vẽ mẫu 2', w: 1500, h: 2000, svg: `<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#ffb36b"/><stop offset=".6" stop-color="#ffe3bd"/></linearGradient><linearGradient id="w" x2="0" y2="1"><stop stop-color="#8fc7b8"/><stop offset="1" stop-color="#1f6f6c"/></linearGradient></defs><rect width="1500" height="2000" fill="url(#s)"/><circle cx="1010" cy="520" r="130" fill="#fff4d6"/><path d="M0 1200V760Q90 560 220 610 330 420 470 700 560 640 640 860 760 780 840 1000L900 1200z" fill="#8aa7a0"/><path d="M700 1200Q760 700 930 690 1050 480 1180 760 1300 640 1500 800V1200z" fill="#5f8a82"/><path d="M0 1200V960Q170 780 300 960 420 900 520 1200z" fill="#2f6a5a"/><path d="M1090 1200Q1180 900 1330 930 1430 860 1500 940V1200z" fill="#285f50"/><rect y="1190" width="1500" height="810" fill="url(#w)"/><path d="M930 1210h160l-20 520h-120z" fill="#fff4d6" opacity=".35"/><g stroke="#d8f0e6" stroke-width="8" opacity=".5" stroke-linecap="round"><path d="M140 1330h260M1100 1400h270M240 1840h330M980 1890h260"/></g><path d="M420 1560Q750 1690 1080 1560L1010 1660Q750 1740 490 1660z" fill="#6b3a22"/><path d="M420 1560Q750 1690 1080 1560L1070 1580Q750 1710 432 1580z" fill="#94562f"/><path d="M640 1610q-6-140 60-150t70 150z" fill="#d8323c"/><path d="M790 1610q-6-150 66-158t70 146z" fill="#2c5fa8"/><circle cx="702" cy="1430" r="42" fill="#f3c9a0"/><circle cx="858" cy="1420" r="42" fill="#f3c9a0"/><path d="M702 1330 790 1430Q702 1460 614 1430z" fill="#f0d59b"/><path d="M858 1318 948 1420Q858 1450 768 1420z" fill="#e6c27c"/>` }
].map(s => ({ ...s, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s.w}" height="${s.h}" viewBox="0 0 ${s.w} ${s.h}">${s.svg}</svg>` }));
