export interface Orderable { id: string; order: number; takenAt: string }

/** Chèn ảnh mới vào danh sách đã xếp tay: đúng chỗ theo thời gian, không xê dịch ảnh cũ. */
export function insertOrder(list: Orderable[], takenAt: string): number {
  if (!list.length) return 1;
  const s = [...list].sort((a, b) => a.order - b.order);
  if (!takenAt) return s[s.length - 1]!.order + 1;
  let at = 0;
  for (let i = 0; i < s.length; i++) if (s[i]!.takenAt && s[i]!.takenAt <= takenAt) at = i + 1;
  if (at === 0) return s[0]!.order - 1;
  if (at === s.length) return s[at - 1]!.order + 1;
  return (s[at - 1]!.order + s[at]!.order) / 2;
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  const a = arr.slice();
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x!);
  return a;
}
