import type { Child, Photo } from '@/core/types';
import { uid } from '@/core/types';
import { addDays, todayYmd } from '@/core/dates';
import { db, kvGet, kvSet } from '@/data/db';
import { processImage } from '@/data/importer';
import { addToAlbum, create, createMany, newAlbum } from '@/data/repo';
import { sceneBlob } from './scenes';

type Shot = [scene: string, date: string, o?: { p?: 1 | 2; t?: 'dawn' | 'day' | 'gold' | 'dusk' | 'night'; fav?: 1; place?: string; cap?: string }];
export const DEMO_CHILD = { name: 'Bé Mây', birthDate: '2024-08-10' };

/** Dữ liệu minh họa: nhân vật, ngày tháng, địa điểm đều hư cấu. */
export async function seedDemo(on: (done: number, total: number) => void) {
  if (await kvGet('demoSeeded', false)) return;
  await Promise.all(db.tables.map((t) => t.clear()));
  const today = todayYmd(), back = (n: number) => `${Number(today.slice(0, 4)) - n}${today.slice(4) === '-02-29' ? '-02-28' : today.slice(4)}`;
  const sets: { key: string; title: string; tpl: string; place?: string; who?: string; intro?: string; journal?: string; outro?: string; fav?: boolean; child?: boolean; shots: Shot[]; event?: string }[] = [
    { key: 'love', title: 'Chuyện tình của Ba và Mẹ', tpl: 'love-story', who: 'Ba và Mẹ', intro: 'Hai người, một chiếc máy phim cũ và rất nhiều buổi chiều đi bộ.', journal: 'Hôm ấy trời mưa. Cả hai chỉ có một chiếc ô, thế là đi chung.\nVề sau có thêm nhiều chiếc ô nữa, nhưng thói quen đi chung thì vẫn còn.', outro: 'Rồi mình về chung một nhà.', event: 'Những ngày hẹn hò', shots: [['rain', '2021-06-12T17:40:00', { p: 1, t: 'dusk', fav: 1 }], ['couple', '2021-09-04T17:55:00', { t: 'gold', fav: 1 }], ['tea', '2021-10-17T09:10:00', { p: 2 }], ['lake', '2021-12-26T07:12:00', { t: 'dawn' }], ['flowers', '2022-02-13T10:30:00'], ['couple', '2022-05-01T18:05:00', { p: 1, t: 'dusk' }]] },
    { key: 'wed', title: 'Ngày chung đôi', tpl: 'chung-doi', who: 'Ba và Mẹ', intro: 'Một ngày tháng Mười Một, dưới vòm hoa, hai nhà ngồi lại cùng nhau.', shots: [['wedding', '2022-11-20T09:20:00', { p: 1, fav: 1 }], ['flowers', '2022-11-20T07:40:00', { p: 1 }], ['wedding', '2022-11-20T10:05:00', { fav: 1 }], ['tea', '2022-11-20T14:30:00'], ['couple', '2022-11-20T17:20:00', { t: 'gold' }]] },
    { key: 'child', title: `${DEMO_CHILD.name} – Hành trình khôn lớn`, tpl: 'khon-lon', fav: true, child: true, who: 'Ba, Mẹ và bé Mây', intro: 'Ngày con đến, căn nhà của Ba Mẹ có thêm một thành viên bé xíu. Từ hôm ấy, những điều bình thường nhất cũng trở thành những điều đáng nhớ.', outro: 'Con cứ lớn thật chậm thôi nhé.', shots: [['couple', '2024-04-14T17:10:00', { t: 'gold' }], ['window', '2024-07-06T08:30:00', { p: 1, t: 'dawn' }], ['feet', '2024-08-10T09:15:00', { fav: 1 }], ['sleep', '2024-08-10T15:40:00'], ['crib', '2024-08-14T10:05:00'], ['sleep', '2024-08-17T21:15:00', { p: 1 }], ['window', '2024-09-10T07:50:00', { p: 1, fav: 1 }], ['crib', '2024-10-15T14:20:00'], ['grandma', '2024-11-10T09:30:00', { cap: 'Bà bế con cả buổi sáng' }], ['sleep', '2024-12-10T13:10:00'], ['feet', '2025-01-10T16:45:00', { p: 2 }], ['window', '2025-02-10T07:20:00', { p: 1 }], ['flowers', '2025-04-13T09:35:00'], ['grandma', '2025-06-08T16:10:00'], ['cake', '2025-08-10T18:30:00', { fav: 1, cap: 'Một ngọn nến' }], ['market', '2025-10-05T08:40:00', { p: 1 }], ['beachFamily', '2026-05-02T17:25:00', { t: 'gold', fav: 1 }], ['cake', '2026-08-10T18:45:00', { p: 1 }]] },
    { key: 'dalat', title: 'Đà Lạt, chuyến đi của ba người', tpl: 'adventure', place: 'Đà Lạt', who: 'Ba, Mẹ và bé Mây', event: 'Chuyến du lịch đầu tiên của con', intro: 'Hai chiếc vali. Một chiếc rưỡi là đồ của con.', journal: 'Con ngủ gần hết chuyến đi. Ba Mẹ thay nhau bế con và tranh thủ chụp hình.\nĐến lúc con thức thì xe đã về gần tới nhà.', outro: 'Chuyến sau, con nhớ thức nhé.', shots: [['hills', '2025-02-20T06:35:00', { t: 'dawn', fav: 1, place: 'Đà Lạt' }], ['hillsFamily', '2025-02-20T07:10:00', { t: 'dawn', fav: 1, place: 'Đà Lạt' }], ['market', '2025-02-20T09:20:00', { place: 'Đà Lạt' }], ['lake', '2025-02-20T16:40:00', { t: 'gold', place: 'Đà Lạt' }], ['sleep', '2025-02-20T13:05:00', { p: 1, place: 'Đà Lạt', cap: 'Con ngủ gần hết chuyến đi' }], ['flowers', '2025-02-21T08:15:00', { place: 'Đà Lạt' }], ['tea', '2025-02-21T10:00:00', { p: 2, place: 'Đà Lạt' }], ['hills', '2025-02-21T17:50:00', { t: 'dusk', place: 'Đà Lạt' }], ['hillsFamily', '2025-02-22T07:30:00', { p: 1, t: 'day', place: 'Đà Lạt', fav: 1 }]] },
    { key: 'sea', title: 'Một mùa hè ở biển', tpl: 'summer', place: 'Quy Nhơn', who: 'Cả nhà', event: 'Ba ngày ở biển', shots: [['beach', '2026-05-01T09:30:00', { place: 'Quy Nhơn' }], ['beachFamily', '2026-05-01T17:15:00', { t: 'gold', fav: 1, place: 'Quy Nhơn' }], ['beach', '2026-05-02T06:10:00', { p: 1, t: 'dawn', place: 'Quy Nhơn' }], ['market', '2026-05-02T08:20:00', { place: 'Quy Nhơn' }], ['beachFamily', '2026-05-03T07:05:00', { p: 1, place: 'Quy Nhơn' }]] },
    { key: 'tet', title: 'Tết nhà mình', tpl: 'tet', who: 'Hai bên Nội Ngoại', event: 'Tết sum họp', shots: [['tet', '2025-01-29T09:00:00', { p: 1, fav: 1 }], ['grandma', '2025-01-29T10:20:00', { p: 1 }], ['tet', '2026-02-17T08:30:00', { fav: 1 }], ['tea', '2026-02-17T09:15:00'], ['grandma', '2026-02-18T15:40:00']] },
    { key: 'noel', title: 'Giáng sinh trong phòng khách', tpl: 'christmas', shots: [['xmas', '2024-12-24T19:10:00', { p: 1, fav: 1 }], ['xmas', '2025-12-24T19:30:00', { fav: 1 }], ['tea', '2025-12-25T08:10:00', { p: 2 }]] },
    { key: 'day', title: 'Những khoảnh khắc đời thường', tpl: 'binh-yen', intro: 'Một ngày chẳng có gì đặc biệt, ngoài việc cả nhà được ở bên nhau.', shots: [['tea', `${back(1)}T08:05:00`, { p: 2 }], ['window', `${back(1)}T16:20:00`, { p: 1, fav: 1 }], ['grandma', `${back(2)}T09:45:00`], ['flowers', `${addDays(today, -9)}T07:30:00`], ['lake', `${addDays(today, -4)}T17:20:00`, { t: 'gold', fav: 1 }], ['window', `${addDays(today, -2)}T07:45:00`, { p: 1, t: 'gold' }]] },
  ];
  const total = sets.reduce((a, s) => a + s.shots.length, 0);
  let done = 0, seed = 1;
  const child = await create('children', DEMO_CHILD as Omit<Child, 'id' | 'createdAt' | 'updatedAt'>);
  await createMany('people', ['Ba', 'Mẹ', 'Bé Mây', 'Bà Nội'].map((name) => ({ name })));
  let order = 1;
  for (const s of sets) {
    const dates = s.shots.map((x) => x[1]).sort();
    const ev = s.event ? await create('events', { title: s.event, confirmed: true, startAt: dates[0]!, endAt: dates[dates.length - 1]!, place: s.place }) : null;
    const rows = await Promise.all(s.shots.map(async ([scene, at, o = {}]) => {
      const [w, h] = o.p === 1 ? [1200, 1600] : o.p === 2 ? [1400, 1400] : [1800, 1200];
      const blob = await sceneBlob(scene, { w, h, seed: seed++ + 3, time: o.t });
      const r = await processImage(blob, undefined, false);
      const id = uid(), now = Date.now();
      await db.files.bulkPut(([['thumb', r.thumb], ['preview', r.preview], ['original', blob]] as const).filter(([, b]) => b).map(([variant, b]) => ({ key: `${id}/${variant}`, photoId: id, variant, blob: b!, bytes: b!.size, pinned: 0 as const, at: now })));
      on(++done, total);
      return { id, sha256: r.sha256, phash: r.phash, w: r.w, h: r.h, mime: 'image/jpeg', kind: 'image' as const, bytes: blob.size, takenAt: at, takenSource: 'exif' as const, takenGuessed: false, tzOffset: 420, favorite: !!o.fav, focalX: scene === 'hillsFamily' ? 0.42 : 0.5, focalY: h > w ? 0.6 : 0.62, eventId: ev?.id ?? null, place: o.place, caption: o.cap, peopleIds: [], tags: [], variants: ['thumb', 'preview', 'original'] as Photo['variants'] };
    }));
    const ph = await createMany('photos', rows);
    await createMany('photoMeta', ph.map((p) => ({ id: p.id, fileName: 'demo.jpg', folderPath: '' })));
    const a = await create('albums', newAlbum({ title: s.title, templateId: s.tpl, place: s.place, participants: s.who, intro: s.intro, journal: s.journal, outro: s.outro, favorite: !!s.fav || s.key === 'dalat', order: order++, status: 'published', privacy: 'family', childId: s.child ? child.id : null, coverPhotoId: ph.find((p) => p.favorite)?.id ?? null, tags: s.key === 'dalat' || s.key === 'sea' ? ['du lịch'] : s.key === 'tet' ? ['đại gia đình', 'lễ tết'] : s.key === 'noel' ? ['lễ tết'] : [] }));
    await addToAlbum(a.id, ph.map((p) => p.id));
    if (s.key === 'dalat') await create('milestones', { childId: child.id, title: 'Chuyến du lịch đầu tiên', date: '2025-02-20', note: 'Con ngủ gần hết chuyến đi.', photoId: ph[1]!.id });
    if (s.key === 'child') { await create('milestones', { childId: child.id, title: 'Nụ cười đầu tiên', date: '2024-09-18', photoId: null }); await create('letters', { childId: child.id, from: 'Ba', to: DEMO_CHILD.name, title: 'Gửi con, ngày mở lại cuốn album này', body: 'Rồi một ngày con sẽ lớn, sẽ có những chuyến đi của riêng mình. Ba chỉ mong khi mở lại cuốn album này, con sẽ thấy tuổi thơ mình đã được yêu thương nhiều như thế nào.', writtenAt: '2025-08-10', openAt: '2042-08-10', photoIds: [ph[2]!.id] }); await create('letters', { childId: child.id, from: 'Mẹ', to: DEMO_CHILD.name, title: 'Đêm đầu tiên ở nhà', body: 'Con ngủ được bốn mươi phút thì dậy. Mẹ bế con đi vòng quanh phòng, vừa đi vừa đếm bước.', writtenAt: '2024-08-14', photoIds: [ph[4]!.id] }); }
  }
  await kvSet('demoSeeded', true);
}
export const resetDemo = async () => { await kvSet('demoSeeded', false); location.reload(); };
