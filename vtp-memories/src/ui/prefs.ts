import { create } from 'zustand';
export type Skin = 'luxe' | 'warm' | 'scrap';
export type Theme = 'light' | 'dark' | 'cinema' | 'auto';
export interface Prefs { skin: Skin; theme: Theme; big: boolean; ai: boolean; quotaGb: number; pricePerGb: number; heroPins: string[] }
const DEF: Prefs = { skin: 'warm', theme: 'light', big: false, ai: false, quotaGb: 1, pricePerGb: 0, heroPins: [] };
const load = (): Prefs => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('vtp.prefs') ?? '{}') }; } catch { return DEF; } };
export const usePrefs = create<Prefs>(load);
export function applyPrefs(p = usePrefs.getState()) {
  const d = document.documentElement;
  d.dataset.skin = p.skin; d.dataset.big = p.big ? 'on' : 'off';
  d.dataset.theme = p.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p.theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(d).getPropertyValue('--bg').trim() || '#FAF7F2');
}
export function setPrefs(p: Partial<Prefs>) { usePrefs.setState(p); localStorage.setItem('vtp.prefs', JSON.stringify(usePrefs.getState())); applyPrefs(); }
