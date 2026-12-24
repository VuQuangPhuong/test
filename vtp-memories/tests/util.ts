import type { Photo } from '@/core/types';
export const ph = (id: string, takenAt: string, w = 1600, h = 1200, x: Partial<Photo> = {}): Photo => ({ id, sha256: id, phash: '', w, h, mime: 'image/jpeg', kind: 'image', bytes: 1, takenAt, takenSource: 'exif', takenGuessed: false, favorite: false, focalX: 0.5, focalY: 0.4, peopleIds: [], tags: [], variants: [], createdAt: 0, updatedAt: 0, ...x });
