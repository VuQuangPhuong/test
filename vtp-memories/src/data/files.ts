import type { Variant } from '@/core/types';
import { db } from './db';

/**
 * Giao diện kho lưu trữ. Muốn chuyển sang Cloudflare R2 hay NAS gia đình,
 * chỉ cần viết thêm một adapter theo giao diện này (xem docs/KIEN-TRUC.md).
 */
export interface StorageAdapter {
  readonly id: string;
  put(photoId: string, variant: Variant, blob: Blob, on?: (sent: number, total: number) => void, signal?: AbortSignal): Promise<void>;
  /** URL có thời hạn, không bao giờ là đường dẫn công khai cố định. */
  urls(items: { photoId: string; variant: Variant }[]): Promise<Map<string, string>>;
  remove(photoId: string): Promise<void>;
  usage(): Promise<number | null>;
}
export const fkey = (photoId: string, v: Variant) => `${photoId}/${v}`;

export async function putLocal(photoId: string, variant: Variant, blob: Blob, pinned: 0 | 1 = 0) {
  await db.files.put({ key: fkey(photoId, variant), photoId, variant, blob, bytes: blob.size, pinned, at: Date.now() });
}

let remote: StorageAdapter | null = null;
export const setRemote = (r: StorageAdapter | null) => { remote = r; };
export const getRemote = () => remote;

/* ---------- URL cho giao diện ---------- */
const CAP = 600;
const cache = new Map<string, { url: string; until: number; obj: boolean }>();
const CHAIN: Record<Variant, Variant[]> = {
  thumb: ['thumb', 'preview', 'fhd', 'original'], preview: ['preview', 'fhd', 'uhd', 'original', 'thumb'],
  fhd: ['fhd', 'uhd', 'preview', 'original', 'thumb'], uhd: ['uhd', 'fhd', 'original', 'preview', 'thumb'], original: ['original'],
};
function remember(key: string, url: string, until: number, obj: boolean) {
  cache.set(key, { url, until, obj });
  if (cache.size > CAP) {
    const [k, v] = cache.entries().next().value!;
    cache.delete(k);
    // Trễ thu hồi để ảnh đang hiển thị không bị mất.
    if (v.obj) setTimeout(() => URL.revokeObjectURL(v.url), 60_000);
  }
}
export function forget(photoId: string) { for (const k of [...cache.keys()]) if (k.startsWith(photoId + '/')) cache.delete(k); }

/** Gom nhiều yêu cầu ký URL thành một lần gọi. */
let batch: { photoId: string; variant: Variant; ok: (u: string | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
function signed(photoId: string, variant: Variant): Promise<string | null> {
  return new Promise((ok) => {
    batch.push({ photoId, variant, ok });
    timer ??= setTimeout(async () => {
      const b = batch; batch = []; timer = null;
      try {
        const m = remote ? await remote.urls(b) : new Map<string, string>();
        b.forEach((x) => x.ok(m.get(fkey(x.photoId, x.variant)) ?? null));
      } catch { b.forEach((x) => x.ok(null)); }
    }, 25);
  });
}

export async function mediaUrl(photoId: string, variant: Variant, available?: Variant[]): Promise<string | null> {
  const ck = fkey(photoId, variant);
  const hit = cache.get(ck);
  if (hit && hit.until > Date.now()) { cache.delete(ck); cache.set(ck, hit); return hit.url; }
  for (const v of CHAIN[variant]) {
    const f = await db.files.get(fkey(photoId, v));
    if (f) { const url = URL.createObjectURL(f.blob); remember(ck, url, Infinity, true); return url; }
    if (remote && (!available || available.includes(v))) {
      const u = await signed(photoId, v);
      if (u) { remember(ck, u, Date.now() + 50 * 60_000, false); return u; }
    }
  }
  return null;
}
export async function mediaBlob(photoId: string, variant: Variant, available?: Variant[]): Promise<Blob | null> {
  for (const v of CHAIN[variant]) {
    const f = await db.files.get(fkey(photoId, v));
    if (f) return f.blob;
  }
  const u = await mediaUrl(photoId, variant, available);
  if (!u) return null;
  const r = await fetch(u);
  return r.ok ? r.blob() : null;
}
