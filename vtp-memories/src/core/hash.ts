export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** dHash 64 bit từ ảnh xám 9×8 (72 giá trị). */
export function dHash(gray: ArrayLike<number>): string {
  let hex = '';
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (gray[y * 9 + x]! < gray[y * 9 + x + 1]! ? 1 : 0);
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

const POP = Array.from({ length: 16 }, (_, i) => (i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1) + ((i >> 3) & 1));
export function hamming(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let n = 0;
  for (let i = 0; i < a.length; i++) n += POP[parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)]!;
  return n;
}

export interface Hashed { id: string; sha256: string; phash: string; w: number; h: number }
/** Hash phẳng (ảnh gần đơn sắc) không đủ tin cậy để so sánh. */
const flat = (h: string) => { let n = 0; for (const c of h) n += POP[parseInt(c, 16)]!; return n < 6 || n > 58; };

const pop32 = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

/**
 * Nhóm ảnh gần giống nhau. Hash 64 bit chia 6 khối: hai hash lệch ≤ 5 bit
 * chắc chắn trùng ít nhất một khối, nên không phải so từng cặp.
 */
export function similarGroups(items: Hashed[], maxDist = 5): string[][] {
  const n = items.length, parent = Int32Array.from({ length: n }, (_, i) => i), hi = new Uint32Array(n), lo = new Uint32Array(n);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const buckets = Array.from({ length: 6 }, () => new Map<number, number[]>());
  for (let i = 0; i < n; i++) {
    const it = items[i]!;
    if (it.phash.length !== 16 || flat(it.phash)) continue;
    const h = (hi[i] = parseInt(it.phash.slice(0, 8), 16)), l = (lo[i] = parseInt(it.phash.slice(8), 16)), r = it.w / it.h;
    const keys = [h & 0x7ff, (h >>> 11) & 0x7ff, h >>> 22, l & 0x7ff, (l >>> 11) & 0x7ff, l >>> 22];
    for (let b = 0; b < 6; b++) {
      const arr = buckets[b]!.get(keys[b]!);
      if (!arr) { buckets[b]!.set(keys[b]!, [i]); continue; }
      for (const j of arr) if (pop32(h ^ hi[j]!) + pop32(l ^ lo[j]!) <= maxDist) { const o = items[j]!, q = o.w / o.h; if (Math.abs(r - q) / q < 0.08) parent[find(i)] = find(j); }
      arr.push(i);
    }
  }
  const g = new Map<number, string[]>();
  for (let i = 0; i < n; i++) { const r = find(i), a = g.get(r); if (a) a.push(items[i]!.id); else g.set(r, [items[i]!.id]); }
  return [...g.values()].filter((x) => x.length > 1);
}
