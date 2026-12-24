import type { Album, Photo } from '@/core/types';
import { ratio } from '@/core/types';
import { plain, TRAVEL } from '@/core/folderAlbum';
import { TEMPLATES } from './templates';

/** Chấm điểm mẫu theo chính bộ ảnh: chủ đề, tuổi, địa điểm, hướng ảnh. */
export function suggestTemplates(a: Album, photos: Photo[]): string[] {
  const t = (a.title + ' ' + a.tags.join(' ') + ' ' + (a.place ?? '')).toLowerCase(), u = plain(t), land = photos.filter((p) => ratio(p) > 1.1).length / Math.max(1, photos.length);
  // So cả bản không dấu, vì tên thư mục trên máy thường không có dấu.
  const has = (r: RegExp) => r.test(t) || r.test(u);
  return TEMPLATES.map((x) => { let s = 0; if (a.childId && x.group === 'Em bé') s += 5; if (a.childId && x.id === 'khon-lon') s += 1; if (!a.childId && /\bbe [a-z]/.test(u) && x.group === 'Em bé') s += 4; if (has(/cưới|chung đôi|wedding|dam cuoi|cuoi hoi|an hoi/) && x.group === 'Tình yêu') s += 5; if (has(/tình|yêu|hẹn|tinh yeu/) && x.group === 'Tình yêu') s += 3; if ((a.place || has(/du lịch|chuyến|biển|núi/) || TRAVEL.test(u)) && x.group === 'Du lịch') s += 4; if (has(/tết|\btet\b/) && x.id === 'tet') s += 9; if (has(/giáng sinh|giang sinh|noel|christmas/) && x.id === 'christmas') s += 9; if (has(/sinh nhật|sinh nhat|birthday/) && x.id === 'first-birthday') s += 7; if (has(/biển|hè|summer|\bbien\b/) && x.id === 'summer') s += 4; if (has(/nội|ngoại|gia đình|nhà|ben noi|ben ngoai|gia dinh/) && x.group === 'Gia đình') s += 3; if (has(/tổng kết|năm/) && x.id === 'year') s += 3; if (land > 0.6 && ['cinema', 'travel', 'mag'].includes(x.style)) s += 1; if (land < 0.4 && ['white', 'wedding', 'baby'].includes(x.style)) s += 1; if (x.group === 'Gia đình') s += 0.5; return { id: x.id, s }; }).sort((p, q) => q.s - p.s).slice(0, 3).map((x) => x.id);
}
