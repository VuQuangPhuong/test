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

/**
 * Nhóm ảnh gần giống nhau. Chia hash thành 8 khối: hai hash lệch ≤ 7 bit
 * chắc chắn trùng ít nhất một khối, nên không phải so từng cặp.
 */
export function similarGroups(items: Hashed[], maxDist = 5): string[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const buckets = new Map<string, number[]>();
  items.forEach((it, i) => {
    if (!it.phash || flat(it.phash)) return;
    const seen = new Set<number>();
    for (let b = 0; b < 8; b++) {
      const k = b + ':' + it.phash.slice(b * 2, b * 2 + 2);
      const arr = buckets.get(k) ?? [];
      for (const j of arr) {
        if (seen.has(j)) continue;
        seen.add(j);
        const o = items[j]!;
        const ra = it.w / it.h, rb = o.w / o.h;
        if (Math.abs(ra - rb) / rb < 0.08 && hamming(it.phash, o.phash) <= maxDist) parent[find(i)] = find(j);
      }
      arr.push(i);
      buckets.set(k, arr);
    }
  });
  const g = new Map<number, string[]>();
  items.forEach((it, i) => { const r = find(i); g.set(r, [...(g.get(r) ?? []), it.id]); });
  return [...g.values()].filter((x) => x.length > 1);
}
