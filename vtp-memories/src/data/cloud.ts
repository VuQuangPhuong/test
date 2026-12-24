import { createClient, type RealtimeChannel, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { create as createStore } from 'zustand';
import type { Role, Variant } from '@/core/types';
import { db, type EntityName, ENTITY_NAMES, kvGet, kvSet, mode, type OutboxRow, type UploadRow } from './db';
import { fkey, forget, setRemote, type StorageAdapter } from './files';
import { cloudOn, setCloud, setKicker } from './cloudState';
import { mergeRemote, snake, toLocal, toServer } from './mapping';

/** URL và khóa công khai (publishable/anon). Khóa bí mật KHÔNG được đặt ở đây. */
export interface CloudCfg { url: string; key: string }
export function cloudCfg(): CloudCfg | null {
  try { const s = localStorage.getItem('vtp.cloud'); if (s) return JSON.parse(s) as CloudCfg; } catch { /* bỏ qua cấu hình hỏng */ }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
  return url && key ? { url, key } : null;
}
export function badKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(key.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
}
export function setCloudCfg(c: CloudCfg | null) {
  if (c && badKey(c.key)) throw new Error('Đây là khóa bí mật (service role). Chỉ dùng khóa publishable hoặc anon.');
  if (c) localStorage.setItem('vtp.cloud', JSON.stringify(c)); else localStorage.removeItem('vtp.cloud');
}
let client: SupabaseClient | null = null;
export function sb(): SupabaseClient | null {
  const c = cloudCfg();
  if (!c) return null;
  client ??= createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'vtp.auth', detectSessionInUrl: false } });
  return client;
}
export async function fn<T>(name: string, body: object): Promise<T> {
  const c = cloudCfg();
  if (!c) throw new Error('Chưa cấu hình máy chủ.');
  const s = (await sb()!.auth.getSession()).data.session;
  const r = await fetch(`${c.url}/functions/v1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: c.key, authorization: `Bearer ${s?.access_token ?? c.key}` }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ message: 'Máy chủ không phản hồi đúng.' }));
  if (!r.ok) throw Object.assign(new Error((j as { message?: string }).message ?? 'Máy chủ báo lỗi.'), { code: (j as { error?: string }).error });
  return j as T;
}

export interface Member { family_id: string; user_id: string; role: Role; display_name: string; email: string }
interface CloudState {
  ready: boolean; session: Session | null; member: Member | null;
  phase: 'off' | 'idle' | 'syncing' | 'offline' | 'error'; error: string | null; lastSync: number | null; pending: number; conflicts: number;
}
export const useCloud = createStore<CloudState>(() => ({ ready: false, session: null, member: null, phase: 'off', error: null, lastSync: null, pending: 0, conflicts: 0 }));
const set = useCloud.setState;

/** Vai trò trên thiết bị này. Chưa nối máy chủ thì người giữ máy là chủ. */
export function useRole(): Role { return useCloud((s) => (mode === 'demo' || !s.session ? (cloudCfg() && s.ready && !s.session && mode === 'real' && localStorage.getItem('vtp.linked') ? 'guest' : 'owner') : (s.member?.role ?? 'guest'))); }
export const canEdit = (r: Role) => r === 'owner' || r === 'editor';

/* ---------- Kho Supabase ---------- */
class SupabaseStorage implements StorageAdapter {
  readonly id = 'supabase';
  constructor(private c: SupabaseClient, private family: string) {}
  path(p: string, v: Variant) { return `${this.family}/${p}/${v}`; }
  async put(photoId: string, variant: Variant, blob: Blob, on?: (s: number, t: number) => void, signal?: AbortSignal) {
    const name = this.path(photoId, variant);
    if (blob.size < 5 * 1024 * 1024) {
      const { error } = await this.c.storage.from('family').upload(name, blob, { contentType: blob.type || 'application/octet-stream', upsert: true, cacheControl: '31536000' });
      if (error && !/exists/i.test(error.message)) throw error;
      on?.(blob.size, blob.size);
      return;
    }
    // File lớn: tải lên từng phần 6 MB, mất mạng thì tiếp tục từ chỗ dở.
    const { Upload } = await import('tus-js-client');
    const cfg = cloudCfg()!;
    await new Promise<void>((ok, no) => {
      const up = new Upload(blob, {
        endpoint: `${cfg.url}/storage/v1/upload/resumable`, retryDelays: [0, 1500, 4000, 10000, 20000], chunkSize: 6 * 1024 * 1024, uploadDataDuringCreation: true, removeFingerprintOnSuccess: true,
        fingerprint: async () => `vtp:${name}:${blob.size}`,
        headers: { 'x-upsert': 'true', apikey: cfg.key },
        metadata: { bucketName: 'family', objectName: name, contentType: blob.type || 'application/octet-stream', cacheControl: '31536000' },
        onBeforeRequest: async (req) => { const s = (await this.c.auth.getSession()).data.session; req.setHeader('authorization', `Bearer ${s?.access_token ?? ''}`); },
        onProgress: (s, t) => on?.(s, t), onError: no, onSuccess: () => ok(),
      });
      signal?.addEventListener('abort', () => { void up.abort(); no(new DOMException('Đã dừng', 'AbortError')); });
      void up.findPreviousUploads().then((prev) => { if (prev[0]) up.resumeFromPreviousUpload(prev[0]); up.start(); });
    });
  }
  async urls(items: { photoId: string; variant: Variant }[]) {
    const m = new Map<string, string>();
    for (let i = 0; i < items.length; i += 100) {
      const { data } = await this.c.storage.from('family').createSignedUrls(items.slice(i, i + 100).map((x) => this.path(x.photoId, x.variant)), 3600);
      data?.forEach((d) => { if (d.signedUrl && d.path) m.set(d.path.slice(this.family.length + 1), d.signedUrl); });
    }
    return m;
  }
  async remove(photoId: string) {
    const { error } = await this.c.storage.from('family').remove((['thumb', 'preview', 'fhd', 'uhd', 'original'] as Variant[]).map((v) => this.path(photoId, v)));
    if (error) throw error;
  }
  async usage() { const { data } = await this.c.rpc('storage_usage'); return typeof data === 'number' ? data : null; }
}
let store: SupabaseStorage | null = null;

/* ---------- Đồng bộ ---------- */
const PUSH = 200;
async function push(c: SupabaseClient, family: string) {
  for (;;) {
    const rows = await db.outbox.orderBy('seq').limit(PUSH).toArray();
    if (!rows.length) return;
    let i = 0;
    while (i < rows.length) {
      const r = rows[i]!;
      if (r.op === 'insert') {
        const same: OutboxRow[] = [];
        while (i < rows.length && rows[i]!.op === 'insert' && rows[i]!.table === r.table) same.push(rows[i++]!);
        const { error } = await c.from(snake(r.table)).upsert(same.map((x) => ({ ...toServer(r.table, x.patch), family_id: family })), { onConflict: 'id', ignoreDuplicates: true, defaultToNull: false });
        if (error) await rejected(same, error);
        else await db.outbox.bulkDelete(same.map((x) => x.seq!));
      } else {
        i++;
        const { error } = await c.from(snake(r.table)).update(toServer(r.table, r.patch)).eq('id', r.id);
        if (error) await rejected([r], error);
        else await db.outbox.delete(r.seq!);
      }
    }
  }
}
/** Lỗi quyền/dữ liệu thì bỏ khỏi hàng đợi và báo; lỗi mạng thì giữ lại để thử sau. */
async function rejected(rows: OutboxRow[], error: { code?: string; message: string }) {
  if (error.code && /^(22|23|42|P0|PGRST[12])/.test(error.code)) {
    await db.outbox.bulkDelete(rows.map((x) => x.seq!));
    const log = await kvGet<{ at: number; table: string; id: string; message: string }[]>('rejected', []);
    await kvSet('rejected', [...log, ...rows.map((x) => ({ at: Date.now(), table: x.table, id: x.id, message: error.message }))].slice(-100));
    return;
  }
  throw new Error(error.message);
}

async function pull(c: SupabaseClient) {
  for (const t of ENTITY_NAMES) {
    // Lùi 300 số để không sót giao dịch ghi song song.
    const saved = await kvGet<number>('cursor:' + t, 0);
    let cur = Math.max(0, saved - 300), top = saved;
    for (;;) {
      const { data, error } = await c.from(snake(t)).select('*').gt('seq', cur).order('seq').limit(1000);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      await apply(t, data as Record<string, unknown>[]);
      cur = Number(data[data.length - 1]!.seq); top = Math.max(top, cur);
      if (data.length < 1000) break;
    }
    if (top !== saved) await kvSet('cursor:' + t, top);
  }
}
async function apply(t: EntityName, rows: Record<string, unknown>[]) {
  await db.transaction('rw', db.table(t), db.outbox, db.conflicts, async () => {
    for (const r of rows) {
      const remote = toLocal(t, r);
      const local = (await db.table(t).get(remote.id as string)) as Record<string, unknown> | undefined;
      if (local && Number(local.rev ?? 0) >= Number(remote.rev) && !(await db.outbox.where('id').equals(remote.id as string).count())) continue;
      const pend = (await db.outbox.where('id').equals(remote.id as string).toArray()).filter((o) => o.table === t);
      const { row, conflicts } = mergeRemote(remote, pend);
      await db.table(t).put(row);
      for (const k of conflicts) await db.conflicts.add({ table: t, rowId: remote.id as string, ...k, at: Date.now() });
      // Lấy bản máy chủ làm mốc mới để không báo lại cùng một xung đột.
      if (conflicts.length) for (const o of pend) await db.outbox.update(o.seq!, { base: { ...o.base, ...Object.fromEntries(conflicts.filter((k) => k.field in o.patch).map((k) => [k.field, k.theirs])) } });
    }
  });
}
/** Thành viên bị thu quyền thì bản lưu trên máy cũng phải biến mất. */
async function reconcile(c: SupabaseClient, role: Role) {
  if (role === 'owner') return;
  for (const t of ['albums', 'albumPhotos', 'photos', 'books', 'letters', 'events'] as EntityName[]) {
    const seen = new Set<string>();
    for (let last = ''; ;) {
      const { data, error } = await c.from(snake(t)).select('id').gt('id', last).order('id').limit(1000);
      if (error) throw new Error(error.message);
      data.forEach((d) => seen.add(d.id as string));
      if (data.length < 1000) break;
      last = data[data.length - 1]!.id as string;
    }
    const waiting = new Set((await db.outbox.where('table').equals(t).toArray()).map((o) => o.id));
    const gone = ((await db.table(t).toCollection().primaryKeys()) as string[]).filter((id) => !seen.has(id) && !waiting.has(id));
    if (!gone.length) continue;
    await db.table(t).bulkDelete(gone);
    if (t === 'photos') { await db.files.where('photoId').anyOf(gone).delete(); await db.photoMeta.bulkDelete(gone); gone.forEach(forget); }
  }
}

export interface UploadPolicy { wifiOnly: boolean; paused: boolean }
export const uploadPolicy = () => kvGet<UploadPolicy>('uploadPolicy', { wifiOnly: true, paused: false });
type Conn = { type?: string; effectiveType?: string; saveData?: boolean; addEventListener?: (t: string, f: () => void) => void };
export const conn = () => (navigator as unknown as { connection?: Conn }).connection;
export const onMobileData = () => conn()?.type === 'cellular' || conn()?.saveData === true;

let uploading = false;
export async function runUploads() {
  if (uploading || !store || !navigator.onLine) return;
  uploading = true;
  try {
    await db.uploads.where('status').equals('uploading').modify({ status: 'waiting' });
    const lane = async () => {
      for (;;) {
        const pol = await uploadPolicy();
        if (pol.paused || !navigator.onLine || (pol.wifiOnly && onMobileData())) return;
        const job = await db.transaction('rw', db.uploads, async () => {
          // Bản nhỏ trước để người thân xem được sớm, bản gốc sau.
          const w = await db.uploads.where('status').equals('waiting').toArray();
          const rank = (u: UploadRow) => ({ thumb: 0, preview: 1, fhd: 2, uhd: 3, original: 4 })[u.variant];
          const u = w.sort((a, b) => rank(a) - rank(b) || a.at - b.at)[0];
          if (u) await db.uploads.update(u.key, { status: 'uploading' });
          return u;
        });
        if (!job) return;
        const f = await db.files.get(job.key);
        if (!f) { await db.uploads.delete(job.key); continue; }
        try {
          let last = 0;
          await store!.put(job.photoId, job.variant, f.blob, (sent) => { if (Date.now() - last > 400) { last = Date.now(); void db.uploads.update(job.key, { sent }); } });
          await db.uploads.delete(job.key);
        } catch (e) {
          const attempts = job.attempts + 1;
          await db.uploads.update(job.key, { status: navigator.onLine && attempts >= 5 ? 'failed' : 'waiting', attempts, error: e instanceof Error ? e.message : String(e) });
          if (!navigator.onLine) return;
          await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** attempts)));
        }
      }
    };
    await Promise.all([lane(), lane(), lane()]);
  } finally { uploading = false; void counts(); }
}
export const retryUploads = async () => { await db.uploads.where('status').equals('failed').modify({ status: 'waiting', attempts: 0 }); void runUploads(); };

export async function counts() { set({ pending: (await db.outbox.count()) + (await db.uploads.count()), conflicts: await db.conflicts.count() }); }

/** Ảnh do Sync Agent gửi mà chưa có bản xem (HEIC, video): máy của người cập nhật bổ sung dần. */
let filling = false;
async function fillMissing() {
  const r = useCloud.getState().member?.role;
  if (filling || !store || !r || !canEdit(r) || !navigator.onLine || onMobileData()) return;
  filling = true;
  try {
    const miss = (await db.photos.filter((p) => !p.deletedAt && !p.variants.includes('thumb') && p.variants.includes('original')).toArray()).slice(0, 20);
    if (!miss.length) return;
    const [{ processAny }, { patch }] = await Promise.all([import('./importer'), import('./repo')]);
    for (const p of miss) {
      const u = (await store.urls([{ photoId: p.id, variant: 'original' }])).get(fkey(p.id, 'original'));
      const b = u ? await fetch(u).then((x) => (x.ok ? x.blob() : null)).catch(() => null) : null;
      if (!b) continue;
      const v = await processAny(new File([b], (await db.photoMeta.get(p.id))?.fileName ?? 'anh', { type: p.mime })).catch(() => null);
      if (!v) continue;
      const out = ([['thumb', v.thumb], ['preview', v.preview], ['fhd', v.fhd], ['uhd', v.uhd]] as [Variant, Blob | null][]).filter((x): x is [Variant, Blob] => !!x[1]);
      for (const [k, x] of out) await store.put(p.id, k, x);
      forget(p.id);
      await patch('photos', p.id, { w: v.w, h: v.h, phash: v.phash, durationSec: v.duration ?? null, variants: [...out.map(([k]) => k), 'original'] });
    }
  } finally { filling = false; }
}

let running: Promise<void> | null = null, again = false;
export function syncNow(): Promise<void> {
  if (!cloudOn()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    const c = sb()!, m = useCloud.getState().member!;
    if (!navigator.onLine) { set({ phase: 'offline' }); return; }
    set({ phase: 'syncing', error: null });
    try {
      // Đọc trước rồi mới đẩy: nếu máy khác vừa sửa cùng chỗ thì ghi nhận xung đột thay vì đè mất.
      do { again = false; await pull(c); if (await db.outbox.count()) { await push(c, m.family_id); await pull(c); } } while (again);
      await reconcile(c, m.role);
      set({ phase: 'idle', lastSync: Date.now() });
    } catch (e) { set({ phase: navigator.onLine ? 'error' : 'offline', error: e instanceof Error ? e.message : String(e) }); }
    await counts();
    void runUploads(); void fillMissing().catch(() => {});
  })().finally(() => { running = null; });
  return running;
}

/** Lần đầu nối máy chủ: đưa toàn bộ dữ liệu đang có trên máy vào hàng đợi. */
async function enqueueAll() {
  if (await kvGet('enqueued', false)) return;
  const now = Date.now();
  await db.transaction('rw', [db.outbox, db.uploads, db.files, db.kv, ...ENTITY_NAMES.map((t) => db.table(t))], async () => {
    for (const t of ENTITY_NAMES) {
      const rows = (await db.table(t).toArray()) as { id: string; rev?: number }[];
      await db.outbox.bulkAdd(rows.filter((r) => !r.rev).map((r) => ({ table: t, id: r.id, op: 'insert' as const, patch: { ...r }, base: {}, at: now })));
    }
    await db.files.each((f) => { void db.uploads.put({ key: fkey(f.photoId, f.variant), photoId: f.photoId, variant: f.variant, status: 'waiting', bytes: f.bytes, sent: 0, attempts: 0, at: now }); });
    await db.kv.put({ key: 'enqueued', value: true });
  });
}

let channel: RealtimeChannel | null = null, debounce: ReturnType<typeof setTimeout> | null = null;
const soon = (ms = 700) => { if (debounce) clearTimeout(debounce); debounce = setTimeout(() => void syncNow(), ms); };

async function connect(session: Session | null) {
  const c = sb()!;
  if (!session) { set({ session: null, member: null, phase: 'off', ready: true }); setCloud(false); setRemote(null); store = null; if (channel) { void c.removeChannel(channel); channel = null; } return; }
  let member = (await kvGet<Member | null>('member', null));
  if (member?.user_id !== session.user.id) member = null;
  if (navigator.onLine) {
    const { data, error } = await c.from('members').select('*').eq('user_id', session.user.id).maybeSingle();
    if (!error) {
      member = data as Member | null;
      if (!member) { const { data: role } = await c.rpc('accept_invite', { my_name: (session.user.user_metadata?.name as string) ?? '' }); if (role) member = (await c.from('members').select('*').eq('user_id', session.user.id).maybeSingle()).data as Member | null; }
      await kvSet('member', member);
    }
  }
  if (!member) { set({ session, member: null, ready: true, phase: 'off' }); return; }
  localStorage.setItem('vtp.linked', '1');
  store = new SupabaseStorage(c, member.family_id);
  setRemote(store); setCloud(true); setKicker(() => soon());
  set({ session, member, ready: true });
  if (canEdit(member.role)) await enqueueAll();
  if (!channel) channel = c.channel('sync').on('postgres_changes', { event: '*', schema: 'public', table: 'sync_ticks' }, () => soon(400)).subscribe();
  void syncNow();
}
let started = false;
export function startCloud() {
  if (started) return;
  started = true;
  if (mode === 'demo' || !cloudCfg()) { set({ ready: true }); return; }
  const c = sb()!;
  void c.auth.getSession().then(({ data }) => connect(data.session)).catch(() => set({ ready: true }));
  c.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' && s?.user.id !== useCloud.getState().session?.user.id) setTimeout(() => void connect(s), 0); if (ev === 'SIGNED_OUT') setTimeout(() => void connect(null), 0); });
  addEventListener('online', () => soon(200));
  addEventListener('offline', () => { if (cloudOn()) set({ phase: 'offline' }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(200); });
  conn()?.addEventListener?.('change', () => void runUploads());
  setInterval(() => { if (!document.hidden) soon(0); }, 5 * 60_000);
}
export const reconnect = async () => connect((await sb()!.auth.getSession()).data.session);

export async function signOut(wipe: boolean) {
  await sb()?.auth.signOut();
  localStorage.removeItem('vtp.linked');
  if (wipe) {
    await db.delete();
    for (const k of await caches.keys()) if (k.startsWith('vtp-media')) await caches.delete(k);
    location.reload();
  }
}
/** Chủ sở hữu xóa hẳn: gỡ file trên máy chủ rồi mới gỡ dòng dữ liệu. */
export async function purgeRemote(now = Date.now()) {
  if (!store || useCloud.getState().member?.role !== 'owner' || !navigator.onLine) return;
  const c = sb()!, limit = now - 30 * 864e5;
  const { data } = await c.from('photos').select('id').lt('deleted_at', limit).limit(500);
  for (const p of data ?? []) { await store.remove(p.id as string); await c.from('album_photos').delete().eq('photo_id', p.id); await c.from('photo_meta').delete().eq('id', p.id); await c.from('photos').delete().eq('id', p.id); }
  for (const t of ['albums', 'letters', 'milestones', 'events']) await c.from(t).delete().lt('deleted_at', limit);
}
export const getStorageUsage = async () => (store && navigator.onLine ? store.usage().catch(() => null) : null);
