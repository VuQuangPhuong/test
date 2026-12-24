export type ID = string;

export interface Base {
  id: ID;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  /** Phiên bản phía máy chủ – dùng phát hiện xung đột. */
  rev?: number;
}

/** Nguồn xác định ngày chụp, theo đúng thứ tự ưu tiên trong yêu cầu VI. */
export type DateSource = 'exif' | 'metadata' | 'filename' | 'folder' | 'mtime' | 'manual' | 'unknown';

export interface Photo extends Base {
  sha256: string;
  phash: string;
  w: number;
  h: number;
  mime: string;
  kind: 'image' | 'video';
  bytes: number;
  /** Giờ địa phương nơi chụp, dạng YYYY-MM-DDTHH:mm:ss; rỗng nếu chưa rõ. */
  takenAt: string;
  takenSource: DateSource;
  /** true khi ngày chỉ là suy đoán. */
  takenGuessed: boolean;
  /** Lệch múi giờ (phút) nơi chụp, nếu EXIF có ghi. */
  tzOffset?: number | null;
  favorite: boolean;
  /** Vùng chủ thể, 0..1. */
  focalX: number;
  focalY: number;
  focalSet?: boolean;
  eventId?: ID | null;
  place?: string;
  caption?: string;
  peopleIds: ID[];
  tags: string[];
  durationSec?: number | null;
  variants: Variant[];
}

export type Variant = 'thumb' | 'preview' | 'fhd' | 'uhd' | 'original';

/** Dữ liệu nhạy cảm – tách bảng, không bao giờ đi kèm bản chia sẻ. */
export interface PhotoMeta extends Base {
  fileName: string;
  folderPath: string;
  fileMtime?: number;
  camera?: string;
  lens?: string;
  lat?: number | null;
  lng?: number | null;
}

export type Privacy = 'private' | 'family' | 'link' | 'link_pin' | 'public';

export interface Album extends Base {
  title: string;
  parentId?: ID | null;
  kind: 'album' | 'collection';
  coverPhotoId?: ID | null;
  startDate?: string;
  endDate?: string;
  place?: string;
  participants?: string;
  description?: string;
  intro?: string;
  journal?: string;
  outro?: string;
  templateId: string;
  privacy: Privacy;
  order: number;
  status: 'draft' | 'published';
  favorite: boolean;
  hidden: boolean;
  sortMode: 'time' | 'manual';
  childId?: ID | null;
  tags: string[];
}

export interface AlbumPhoto extends Base {
  albumId: ID;
  photoId: ID;
  order: number;
}

export interface FamilyEvent extends Base {
  title: string;
  /** Tên do gia đình duyệt; nếu false thì chỉ là gợi ý trung tính. */
  confirmed: boolean;
  startAt: string;
  endAt: string;
  place?: string;
  note?: string;
}

export interface Person extends Base { name: string; relation?: string; avatarPhotoId?: ID | null }

export interface Child extends Base {
  name: string;
  nickname?: string;
  birthDate: string;
  birthTime?: string;
  avatarPhotoId?: ID | null;
}

export interface Milestone extends Base {
  childId: ID;
  title: string;
  date: string;
  note?: string;
  photoId?: ID | null;
}

export interface Letter extends Base {
  childId?: ID | null;
  from: string;
  to: string;
  title: string;
  body: string;
  writtenAt: string;
  openAt?: string;
  photoIds: ID[];
}

export interface Draft extends Base {
  targetKind: 'album' | 'letter' | 'event' | 'free';
  targetId?: ID | null;
  field: string;
  text: string;
  tone: string;
  source: 'ai' | 'template';
  status: 'draft' | 'approved' | 'rejected';
}

export interface BoardItem extends Base {
  board: string;
  kind: 'template' | 'link' | 'image';
  title: string;
  url?: string;
  templateId?: string;
  photoId?: ID | null;
  note?: string;
}

/* ---------- Photobook ---------- */
export const PAGE_W = 800;
export const PAGE_H = 1000;

export type FrameKind = 'none' | 'thin' | 'mat' | 'polaroid' | 'film' | 'rounded' | 'arch' | 'circle' | 'torn' | 'stamp' | 'shadow';
export type Texture = 'none' | 'paper' | 'kraft' | 'linen' | 'grid' | 'dots' | 'film' | 'lines';

interface ElBase {
  id: string;
  x: number; y: number; w: number; h: number;
  rot?: number;
  opacity?: number;
  locked?: boolean;
}
export interface PhotoEl extends ElBase {
  type: 'photo';
  photoId: ID | null;
  frame: FrameKind;
  /** Vị trí trong khung 0..1 và mức phóng ≥ 1. Không sửa file gốc. */
  cx: number; cy: number; zoom: number;
  fit?: 'cover' | 'contain';
  /** Ảnh tràn 2 trang: phần nào của ảnh rộng gấp đôi. */
  spread?: 'left' | 'right';
}
export interface TextEl extends ElBase {
  type: 'text';
  text: string;
  font: string;
  size: number;
  color: string;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  weight?: number;
  italic?: boolean;
  lh?: number;
  ls?: number;
  upper?: boolean;
  role?: string;
}
export interface StickerEl extends ElBase { type: 'sticker'; name: string; color: string; color2?: string }
export interface ShapeEl extends ElBase {
  type: 'shape';
  shape: 'rect' | 'ellipse' | 'line' | 'tape' | 'thread';
  fill?: string; stroke?: string; sw?: number; radius?: number;
}
export type El = PhotoEl | TextEl | StickerEl | ShapeEl;

export type PageKind =
  | 'cover' | 'opening' | 'chapter' | 'photos' | 'full' | 'spreadL' | 'spreadR'
  | 'journal' | 'letter' | 'year' | 'ending' | 'back' | 'blank';

export interface BookPage {
  id: string;
  kind: PageKind;
  bg: string;
  texture: Texture;
  els: El[];
  locked?: boolean;
  /** Đã chỉnh tay – dàn trang tự động sẽ không đụng tới. */
  edited?: boolean;
  t0?: string;
  t1?: string;
}

export interface Book extends Base {
  albumId: ID;
  title: string;
  templateId: string;
  pages: BookPage[];
}

export interface UserTemplate extends Base {
  name: string;
  page: BookPage;
}

export type Role = 'owner' | 'editor' | 'family' | 'guest';

export const VARIANT_SIZE: Record<Exclude<Variant, 'original'>, number> = { thumb: 400, preview: 1280, fhd: 1920, uhd: 3840 };

export const uid = (): ID => crypto.randomUUID();
export const ratio = (p: { w: number; h: number }) => (p.w && p.h ? p.w / p.h : 1);
