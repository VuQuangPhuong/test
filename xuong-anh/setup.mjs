// Tải thư viện, font, sticker và mô hình tách nền từ npm vào vendor/ (không lưu trong git).
// Chạy: node xuong-anh/setup.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'vendor');
const tmp = mkdtempSync(join(tmpdir(), 'xuong-anh-'));
mkdirSync(join(out, 'fonts'), { recursive: true });

function pkg(spec) {
  const dir = join(tmp, spec.replace(/[^\w.]/g, '_'));
  mkdirSync(dir);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const tgz = execFileSync(npm, ['pack', spec, '--silent'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }).trim().split('\n').pop();
  execFileSync('tar', ['xzf', tgz], { cwd: dir });
  console.log('đã tải', spec);
  return join(dir, 'package');
}

copyFileSync(join(pkg('jszip@3.10.1'), 'dist/jszip.min.js'), join(out, 'jszip.min.js'));
copyFileSync(join(pkg('ag-psd@34.2.8'), 'dist/bundle.js'), join(out, 'ag-psd.js'));
copyFileSync(join(pkg('libheif-js@1.23.7'), 'libheif-wasm/libheif-bundle.js'), join(out, 'libheif.js'));
const ort = join(pkg('onnxruntime-web@1.22.0'), 'dist');
copyFileSync(join(ort, 'ort.wasm.min.mjs'), join(out, 'ort.mjs'));
copyFileSync(join(ort, 'ort-wasm-simd-threaded.mjs'), join(out, 'ort-wasm-simd-threaded.mjs'));
copyFileSync(join(ort, 'ort-wasm-simd-threaded.wasm'), join(out, 'ort.wasm'));

// Mô hình ISNet (bản nén 44 MB của IMG.LY, giấy phép AGPL), chia hai phần cho dễ phục vụ.
const model = join(pkg('@imgly/background-removal-data@1.4.5'), 'dist');
const parts = JSON.parse(readFileSync(join(model, 'resources.json'), 'utf8'))['/models/small'].chunks;
const bytes = Buffer.concat(parts.map(c => readFileSync(join(model, c.hash))));
const half = Math.ceil(bytes.length / 2);
writeFileSync(join(out, 'model-0.bin'), bytes.subarray(0, half));
writeFileSync(join(out, 'model-1.bin'), bytes.subarray(half));

const fonts = { 'charm': [400, 700], 'dancing-script': [400, 700], 'great-vibes': [400], 'style-script': [400], 'grechen-fuemen': [400], 'alex-brush': [400], 'charmonman': [400, 700], 'pacifico': [400], 'lobster': [400], 'patrick-hand': [400], 'mali': [400, 700], 'itim': [400], 'sriracha': [400], 'fuzzy-bubbles': [400, 700], 'playfair-display': [400, 700], 'be-vietnam-pro': [400, 600, 700] };
const ranges = {
  vietnamese: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
};
let css = '';
for (const [f, weights] of Object.entries(fonts)) {
  const dir = join(pkg(`@fontsource/${f}`), 'files');
  const name = f.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  for (const w of weights) for (const s of ['vietnamese', 'latin']) {
    const file = `${f}-${s}-${w}-normal.woff2`;
    if (!existsSync(join(dir, file))) continue;
    copyFileSync(join(dir, file), join(out, 'fonts', file));
    css += `@font-face{font-family:"${name}";font-weight:${w};font-display:swap;src:url(fonts/${file}) format("woff2");unicode-range:${ranges[s]}}\n`;
  }
}
writeFileSync(join(out, 'fonts.css'), css);

// Sticker Fluent Emoji của Microsoft (MIT), dạng vector nên in lớn vẫn nét.
const pick = {
  'Tết': 'red-envelope:Lì xì|red-paper-lantern:Lồng đèn|firecracker:Pháo|fireworks:Pháo hoa|sparkler:Pháo bông|dragon-face:Rồng|horse-face:Ngựa|carousel-horse:Ngựa gỗ|goat:Dê|monkey-face:Khỉ|rooster:Gà trống|dog-face:Chó|pig-face:Heo|mouse-face:Chuột|ox:Trâu|tiger-face:Cọp|cat-face:Mèo|snake:Rắn|cherry-blossom:Hoa đào|blossom:Hoa vàng|bouquet:Bó hoa|tangerine:Quýt|watermelon:Dưa hấu|folded-hands:Chắp tay|money-bag:Túi tiền|coin:Đồng tiền|teapot:Ấm trà|teacup-without-handle:Tách trà|moon-cake:Bánh trung thu|full-moon-face:Trăng rằm|christmas-tree:Cây thông|santa-claus:Ông già Noel|snowman:Người tuyết|wrapped-gift:Quà|ribbon:Nơ|jack-o-lantern:Bí ngô',
  'Yêu thương': 'red-heart:Tim đỏ|pink-heart:Tim hồng|two-hearts:Hai tim|sparkling-heart:Tim lấp lánh|growing-heart:Tim lớn dần|revolving-hearts:Tim xoay|heart-with-ribbon:Tim nơ|heart-with-arrow:Tim mũi tên|heart-hands:Tay hình tim|hand-with-index-finger-and-thumb-crossed:Bắn tim|love-letter:Thư tình|kiss-mark:Nụ hôn|ring:Nhẫn|wedding:Đám cưới|rose:Hoa hồng|tulip:Hoa tulip|sunflower:Hoa hướng dương|hibiscus:Dâm bụt|smiling-face-with-hearts:Mặt yêu|smiling-face-with-heart-eyes:Mắt tim|face-blowing-a-kiss:Hôn gió|hugging-face:Ôm|people-hugging:Ôm nhau|smiling-cat-with-heart-eyes:Mèo mắt tim|teddy-bear:Gấu bông|house-with-garden:Tổ ấm|dove:Bồ câu',
  'Em bé': 'baby:Em bé|baby-angel:Thiên thần|baby-bottle:Bình sữa|pregnant-woman:Mang bầu|breast-feeding:Cho bú|child:Trẻ em|girl:Bé gái|boy:Bé trai|footprints:Dấu chân|baby-chick:Gà con|hatching-chick:Gà nở|front-facing-baby-chick:Gà xòe cánh|rabbit-face:Thỏ|bear:Gấu|panda:Gấu trúc|koala:Koala|penguin:Chim cánh cụt|unicorn:Kỳ lân|rainbow:Cầu vồng|balloon:Bóng bay|birthday-cake:Bánh sinh nhật|cupcake:Bánh cupcake|lollipop:Kẹo mút|bubbles:Bong bóng|puzzle-piece:Xếp hình|crown:Vương miện|glowing-star:Sao sáng|crescent-moon:Trăng khuyết',
  'Du lịch': 'airplane:Máy bay|high-speed-train:Tàu cao tốc|locomotive:Tàu hỏa|automobile:Ô tô|motor-scooter:Xe máy|bicycle:Xe đạp|sailboat:Thuyền buồm|canoe:Thuyền|passenger-ship:Du thuyền|luggage:Vali|backpack:Ba lô|world-map:Bản đồ|compass:La bàn|round-pushpin:Ghim vị trí|camera-with-flash:Máy ảnh|selfie:Tự sướng|beach-with-umbrella:Bãi biển|palm-tree:Cây dừa|desert-island:Đảo|mountain:Núi|national-park:Phong cảnh|camping:Cắm trại|tent:Lều|sun-with-face:Mặt trời|sun-behind-small-cloud:Nắng nhẹ|cloud:Mây|water-wave:Sóng|sunrise-over-mountains:Bình minh|sunset:Hoàng hôn|lotus:Hoa sen|sunglasses:Kính mát|hiking-boot:Giày leo núi|hot-springs:Suối nóng|department-store:Phố|tropical-drink:Nước mát|spiral-shell:Vỏ ốc',
  'Thể thao': 'man-running:Nam chạy|woman-running:Nữ chạy|running-shoe:Giày chạy|running-shirt:Áo chạy|sports-medal:Huy chương|1st-place-medal:Huy chương vàng|2nd-place-medal:Huy chương bạc|3rd-place-medal:Huy chương đồng|trophy:Cúp|chequered-flag:Cờ đích|stopwatch:Đồng hồ bấm giờ|soccer-ball:Bóng đá|ping-pong:Bóng bàn|badminton:Cầu lông|tennis:Tennis|basketball:Bóng rổ|volleyball:Bóng chuyền|man-biking:Đạp xe|man-swimming:Bơi|flexed-biceps:Cơ bắp|fire:Lửa|high-voltage:Tia sét|hundred-points:100 điểm|bullseye:Trúng đích|sweat-droplets:Mồ hôi',
  'Công việc': 'construction-worker:Công nhân|rescue-workers-helmet:Mũ bảo hộ|building-construction:Công trường|hammer-and-wrench:Dụng cụ|gear:Bánh răng|electric-plug:Phích điện|light-bulb:Bóng đèn|battery:Pin|factory:Nhà máy|office-building:Văn phòng|laptop:Máy tính|briefcase:Cặp|handshake:Bắt tay|clapping-hands:Vỗ tay|graduation-cap:Mũ tốt nghiệp|books:Sách|open-book:Sách mở|pencil:Bút chì|microphone:Micro|rocket:Tên lửa|chart-increasing:Tăng trưởng|busts-in-silhouette:Đội nhóm|clinking-beer-mugs:Cụng ly|raising-hands:Giơ tay',
  'Vui nhộn': 'thumbs-up:Thích|ok-hand:OK|victory-hand:Chữ V|love-you-gesture:Yêu|waving-hand:Vẫy tay|sign-of-the-horns:Rock|smiling-face-with-sunglasses:Ngầu|face-with-tears-of-joy:Cười ra nước mắt|rolling-on-the-floor-laughing:Cười lăn|grinning-face-with-smiling-eyes:Cười tươi|winking-face-with-tongue:Lè lưỡi|star-struck:Mắt sao|partying-face:Tiệc|pleading-face:Năn nỉ|loudly-crying-face:Khóc to|face-holding-back-tears:Rưng rưng|zany-face:Tinh nghịch|nerd-face:Mọt sách|thinking-face:Suy nghĩ|exploding-head:Nổ não|face-screaming-in-fear:Hét|relieved-face:Thư giãn|smiling-face-with-halo:Ngoan|yawning-face:Ngáp|see-no-evil-monkey:Khỉ che mắt|party-popper:Pháo giấy|confetti-ball:Bóng giấy|sparkles:Lấp lánh|star:Ngôi sao|dizzy:Sao xoay|speech-balloon:Bong bóng thoại|musical-notes:Nốt nhạc|clapper-board:Quay phim|four-leaf-clover:Cỏ bốn lá|butterfly:Bướm|paw-prints:Dấu chân thú',
  'Ăn uống': 'steaming-bowl:Tô phở|pot-of-food:Nồi lẩu|hot-beverage:Cà phê|bubble-tea:Trà sữa|beer-mug:Bia|clinking-glasses:Nâng ly|baguette-bread:Bánh mì|cooked-rice:Cơm|chopsticks:Đũa|shrimp:Tôm|crab:Cua|lobster:Tôm hùm|ice-cream:Kem|shortcake:Bánh kem|strawberry:Dâu|mango:Xoài|coconut:Dừa|popcorn:Bắp rang'
};
const fluent = JSON.parse(readFileSync(join(pkg('@iconify-json/fluent-emoji@1.2.7'), 'icons.json'), 'utf8')).icons;
const stickers = [];
for (const [cat, list] of Object.entries(pick)) for (const it of list.split('|')) {
  const [id, name] = it.split(':');
  if (!fluent[id]) { console.warn('thiếu sticker', id); continue; }
  stickers.push({ id, name, cat, svg: fluent[id].body });
}
writeFileSync(join(out, 'stickers.json'), '[\n' + stickers.map(s => JSON.stringify(s)).join(',\n') + '\n]\n');
rmSync(tmp, { recursive: true, force: true });
console.log(`Xong: ${stickers.length} sticker, ${Object.keys(fonts).length} font.`);
