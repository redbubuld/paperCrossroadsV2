/** Textes : le français est écrit dans les écrans, les autres langues sont des tables chargées au besoin. */
import { reglages } from './base.js';
export const LANGUES = [['fr', 'Français'], ['nl', 'Nederlands'], ['en', 'English'], ['de', 'Deutsch']];
let table = {}, active = 'fr';
export const langue = () => active;
export async function choisitLangue(l) {
  const v = l || (navigator.languages || [navigator.language]).map((x) => x.slice(0, 2)).find((x) => LANGUES.some(([k]) => k === x)) || 'en';
  table = v === 'fr' ? {} : (await import(`./textes/${v}.js`)).default; active = v; document.documentElement.lang = v;
}
export const T = (s, o) => { const t = table[s] ?? (active === 'fr' ? s.replace(/ (?=[:?!;»])|(?<=«) /g, '\u00a0') : s); return o ? t.replace(/\{(\w+)\}/g, (m, k) => o[k] ?? m) : t; };
const nombre = (v, d) => v.toLocaleString(active, { minimumFractionDigits: d, maximumFractionDigits: d });
export function distance(m) {
  if (reglages.miles) { const mi = m / 1609.344; return mi < .19 ? `${nombre(Math.round(m / .3048 / 50) * 50, 0)} ft` : `${nombre(mi, mi < 100 ? 1 : 0)} mi`; }
  return m < 995 ? `${nombre(m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10, 0)} m` : `${nombre(m / 1000, m < 1e5 ? 1 : 0)} km`;
}
export const heure = (t) => new Date(t).toLocaleTimeString(active, { hour: '2-digit', minute: '2-digit' });
/** Durée lisible, arrondie à 5 minutes. */
export const duree = (min) => { const m = Math.max(5, Math.round(min / 5) * 5), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`; };
export const altitudeTxt = (m) => (reglages.miles ? `${nombre(Math.round(m / .3048), 0)} ft` : `${nombre(Math.round(m), 0)} m`);
export function quand(t) {
  const j = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), d = new Date(t);
  if (j > -7) { const s = new Intl.RelativeTimeFormat(active, { numeric: 'auto' }).format(Math.min(0, j), 'day'); return s[0].toUpperCase() + s.slice(1); }
  return d.toLocaleDateString(active, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
