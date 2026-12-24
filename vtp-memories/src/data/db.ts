import Dexie, { type EntityTable } from 'dexie';
import type { Album, AlbumPhoto, BoardItem, Book, Child, Draft, FamilyEvent, Letter, Milestone, Person, Photo, PhotoMeta, UserTemplate, Variant } from '@/core/types';

export interface FileRow { key: string; photoId: string; variant: Variant; blob: Blob; bytes: number; pinned: 0 | 1; at: number }
export interface OutboxRow { seq?: number; table: EntityName; id: string; op: 'insert' | 'patch'; patch: Record<string, unknown>; base: Record<string, unknown>; at: number; error?: string }
export interface UploadRow { key: string; photoId: string; variant: Variant; status: 'waiting' | 'uploading' | 'done' | 'failed'; bytes: number; sent: number; attempts: number; error?: string; at: number }
export interface ConflictRow { id?: number; table: EntityName; rowId: string; field: string; mine: unknown; theirs: unknown; at: number }
export interface KV { key: string; value: unknown }

export interface Entities {
  photos: Photo; photoMeta: PhotoMeta; albums: Album; albumPhotos: AlbumPhoto; events: FamilyEvent; people: Person; children: Child;
  milestones: Milestone; letters: Letter; drafts: Draft; boardItems: BoardItem; books: Book; userTemplates: UserTemplate;
}
export type EntityName = keyof Entities;
export const ENTITY_NAMES: EntityName[] = ['people', 'children', 'events', 'photos', 'photoMeta', 'albums', 'albumPhotos', 'milestones', 'letters', 'drafts', 'boardItems', 'books', 'userTemplates'];

export class VtpDB extends Dexie {
  photos!: EntityTable<Photo, 'id'>;
  photoMeta!: EntityTable<PhotoMeta, 'id'>;
  albums!: EntityTable<Album, 'id'>;
  albumPhotos!: EntityTable<AlbumPhoto, 'id'>;
  events!: EntityTable<FamilyEvent, 'id'>;
  people!: EntityTable<Person, 'id'>;
  children!: EntityTable<Child, 'id'>;
  milestones!: EntityTable<Milestone, 'id'>;
  letters!: EntityTable<Letter, 'id'>;
  drafts!: EntityTable<Draft, 'id'>;
  boardItems!: EntityTable<BoardItem, 'id'>;
  books!: EntityTable<Book, 'id'>;
  userTemplates!: EntityTable<UserTemplate, 'id'>;
  files!: EntityTable<FileRow, 'key'>;
  outbox!: EntityTable<OutboxRow, 'seq'>;
  uploads!: EntityTable<UploadRow, 'key'>;
  conflicts!: EntityTable<ConflictRow, 'id'>;
  kv!: EntityTable<KV, 'key'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      photos: 'id, takenAt, sha256, eventId, updatedAt', photoMeta: 'id', albums: 'id, order, parentId',
      albumPhotos: 'id, albumId, photoId', events: 'id, startAt', people: 'id', children: 'id', milestones: 'id, childId, date',
      letters: 'id, childId', drafts: 'id, targetId, status', boardItems: 'id, board', books: 'id, albumId', userTemplates: 'id',
      files: 'key, photoId, pinned', outbox: '++seq, id, table', uploads: 'key, photoId, status', conflicts: '++id, rowId', kv: 'key',
    });
  }
}

/** Dữ liệu demo và dữ liệu thật nằm ở hai cơ sở dữ liệu khác nhau, không bao giờ trộn. */
export type Mode = 'real' | 'demo';
export const MODE_KEY = 'vtp.mode';
export const getMode = (): Mode => (typeof localStorage !== 'undefined' && localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real');
export const DB_NAME: Record<Mode, string> = { real: 'vtp-memories', demo: 'vtp-memories-demo' };
export const mode: Mode = getMode();
export const db = new VtpDB(DB_NAME[mode]);

/** Đổi chế độ luôn tải lại trang để không còn sót trạng thái của bên kia. */
export function switchMode(m: Mode) {
  localStorage.setItem(MODE_KEY, m);
  location.hash = '#/';
  location.reload();
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key);
  return (r?.value as T | undefined) ?? fallback;
}
export const kvSet = (key: string, value: unknown) => db.kv.put({ key, value });
