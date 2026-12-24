/** Trạng thái đám mây dùng chung, tách riêng để repo không phụ thuộc vào Supabase. */
let on = false;
let kicker: (() => void) | null = null;
export const cloudOn = () => on;
export const setCloud = (v: boolean) => { on = v; };
export const setKicker = (f: (() => void) | null) => { kicker = f; };
export const kick = () => { if (on) kicker?.(); };
