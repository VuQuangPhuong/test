import { create } from 'zustand';
type Prompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
export const usePwa = create<{ install: Prompt | null; update: (() => void) | null }>(() => ({ install: null, update: null }));
export function startPwa() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); usePwa.setState({ install: e as Prompt }); });
  addEventListener('appinstalled', () => usePwa.setState({ install: null }));
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  addEventListener('load', async () => {
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null);
    if (!reg) return;
    const offer = (w: ServiceWorker) => usePwa.setState({ update: () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage({ type: 'SKIP_WAITING' }); } });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
    setInterval(() => void reg.update(), 3600e3);
  });
}
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
