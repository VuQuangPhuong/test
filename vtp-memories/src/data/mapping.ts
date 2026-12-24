import type { EntityName, OutboxRow } from './db';

export const COLUMNS: Record<EntityName, string[]> = {
  people: ['name', 'relation', 'avatarPhotoId'],
  children: ['name', 'nickname', 'birthDate', 'birthTime', 'avatarPhotoId'],
  events: ['title', 'confirmed', 'startAt', 'endAt', 'place', 'note'],
  photos: ['sha256', 'phash', 'w', 'h', 'mime', 'kind', 'bytes', 'takenAt', 'takenSource', 'takenGuessed', 'tzOffset', 'favorite', 'focalX', 'focalY', 'focalSet', 'eventId', 'place', 'caption', 'peopleIds', 'tags', 'durationSec', 'variants'],
  photoMeta: ['fileName', 'folderPath', 'fileMtime', 'camera', 'lens', 'lat', 'lng'],
  albums: ['title', 'parentId', 'kind', 'coverPhotoId', 'startDate', 'endDate', 'place', 'participants', 'description', 'intro', 'journal', 'outro', 'templateId', 'privacy', 'order', 'status', 'favorite', 'hidden', 'sortMode', 'childId', 'tags'],
  albumPhotos: ['albumId', 'photoId', 'order'],
  milestones: ['childId', 'title', 'date', 'note', 'photoId'],
  letters: ['childId', 'from', 'to', 'title', 'body', 'writtenAt', 'openAt', 'photoIds'],
  drafts: ['targetKind', 'targetId', 'field', 'text', 'tone', 'source', 'status'],
  boardItems: ['board', 'kind', 'title', 'url', 'templateId', 'photoId', 'note'],
  books: ['albumId', 'title', 'templateId', 'pages'],
  userTemplates: ['name', 'page'],
};
const BASE = ['id', 'createdAt', 'updatedAt', 'deletedAt'];
export const snake = (s: string) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const INTS = new Set(['w', 'h', 'bytes', 'tzOffset', 'fileMtime', 'createdAt', 'updatedAt', 'deletedAt']);

/** Chỉ gửi những cột đã khai báo; trường lạ không bao giờ lọt lên máy chủ. */
export function toServer(t: EntityName, o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of [...BASE, ...COLUMNS[t]]) if (k in o) { const v = o[k]; out[snake(k)] = INTS.has(k) && typeof v === 'number' ? Math.round(v) : (v ?? null); }
  return out;
}
export function toLocal(t: EntityName, r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { rev: r.rev };
  for (const k of [...BASE, ...COLUMNS[t]]) { const v = r[snake(k)]; if (v !== undefined) out[k] = v; }
  return out;
}

const eq = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/**
 * Gộp theo từng trường: hai máy sửa hai trường khác nhau thì giữ cả hai.
 * Cùng một trường bị sửa khác nhau thì giữ bản trên máy này và ghi lại bản kia để người dùng chọn.
 */
export function mergeRemote(remote: Record<string, unknown>, pending: OutboxRow[]) {
  const row = { ...remote };
  const conflicts: { field: string; mine: unknown; theirs: unknown }[] = [];
  const first = new Map<string, unknown>();
  for (const o of pending) {
    if (o.op === 'insert') continue;
    for (const [k, v] of Object.entries(o.patch)) {
      if (k === 'updatedAt') continue;
      if (!first.has(k)) first.set(k, o.base[k]);
      row[k] = v;
    }
  }
  for (const [k, base] of first) if (!eq(remote[k], base) && !eq(remote[k], row[k])) conflicts.push({ field: k, mine: row[k], theirs: remote[k] });
  return { row, conflicts };
}
