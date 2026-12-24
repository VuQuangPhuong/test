import { createContext, useContext, useEffect, useState } from 'react';
import type { Variant } from '@/core/types';
import { mediaUrl } from '@/data/files';

/** Nguồn ảnh: trong nhà lấy từ máy/kho riêng; khách lấy URL có thời hạn qua cổng chia sẻ. */
export type Resolver = (photoId: string, variant: Variant) => Promise<string | null>;
export const MediaCtx = createContext<Resolver>((id, v) => mediaUrl(id, v));
export function useMedia(photoId: string | null | undefined, variant: Variant): string | null {
  const get = useContext(MediaCtx);
  const [s, set] = useState<{ k: string; url: string | null }>({ k: '', url: null });
  const k = `${photoId}/${variant}`;
  useEffect(() => {
    if (!photoId) return;
    let live = true;
    void get(photoId, variant).then((url) => { if (live) set({ k, url }); });
    return () => { live = false; };
  }, [get, photoId, variant, k]);
  return s.k === k ? s.url : null;
}
export function Img({ id, v = 'preview', alt = '', className, style, eager }: { id: string | null | undefined; v?: Variant; alt?: string; className?: string; style?: React.CSSProperties; eager?: boolean }) {
  const url = useMedia(id, v);
  return url ? <img crossOrigin={url.startsWith("http") ? "anonymous" : undefined} src={url} alt={alt} className={className} style={style} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} /> : <div className={className} style={{ background: 'var(--line)', ...style }} aria-hidden />;
}
