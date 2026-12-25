/** Cartes gardées sur l'appareil. Une zone = un cache de tuiles, téléchargée à la demande et reprise si elle est coupée. */
import * as base from './base.js';
import { cleTuile, telechargeTuile, police, adresseTuiles } from './carte.js';
import { emprise, plans, plan } from './plans.js';

/* Conditions d'OpenFreeMap : 3 000 tuiles et 50 Mo au plus par téléchargement, 4 demandes à la fois. On reste en dessous. */
export const MAX_TUILES = 1100, KO_TUILE = 45, FOIS = 4, ZMAX = 14;
let zones = []; const ecoute = new Set(); export const surZones = (f) => { ecoute.add(f); return () => ecoute.delete(f); };
const dis = () => ecoute.forEach((f) => f());
export async function charge() { zones = await base.tous('zones'); }
export const listeZones = () => [...zones].sort((a, b) => b.cree - a.cree);
export const zone = (id) => zones.find((z) => z.id === id);
export const zoneDuPlan = (p) => zone('plan-' + p.id);

const tx = (lon, z) => (lon + 180) / 360 * 2 ** z, ty = (lat, z) => { const r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };
/** Tuiles d'une zone, du monde entier au détail. Avec `lignes`, le détail ne suit que le tracé. */
export function tuiles(b, lignes = null) {
  const l = []; for (let z = 0; z <= ZMAX; z++) {
    const n = 2 ** z, borne = (v) => Math.max(0, Math.min(n - 1, Math.floor(v)));
    if (lignes && z > 11) { const v = new Set(); for (const s of lignes) for (const p of s) { const x = tx(p[0], z), y = ty(p[1], z); for (const dx of [-.4, .4]) for (const dy of [-.4, .4]) v.add(borne(x + dx) + '/' + borne(y + dy)); } for (const k of v) l.push([z, ...k.split('/').map(Number)]); continue; }
    for (let x = borne(tx(b[0], z)); x <= borne(tx(b[2], z)); x++) for (let y = borne(ty(b[3], z)); y <= borne(ty(b[1], z)); y++) { l.push([z, x, y]); if (l.length > 60000) return l; }
  } return l;
}
export function marge(b, m = .12) { const dx = Math.max((b[2] - b[0]) * m, .008), dy = Math.max((b[3] - b[1]) * m, .006); return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy]; }
export function tuilesDuPlan(p) { const e = emprise(p); if (!e) return null; let l = tuiles(marge(e)); if (l.length > MAX_TUILES && p.gpx) l = tuiles(marge(e, 0), p.gpx.segments); return l; }
export const enMo = (n) => Math.max(1, Math.round(n * KO_TUILE / 1024));

const cache = (id) => caches.open('zone-' + id);
async function note(z) { const i = zones.findIndex((q) => q.id === z.id); if (i < 0) zones.push(z); else zones[i] = z; await base.ecrit('zones', z); dis(); }
/** Demande une zone. Elle attend le réseau s'il manque. */
export async function demande(o) { if (o.tuiles.length > MAX_TUILES) throw Object.assign(new Error('grand'), { code: 'grand' }); const z = { cree: Date.now(), faites: 0, octets: 0, etat: 'attente', ...o }; await note(z); travaille(); return z; }
export async function supprime(id) { arrets.get(id)?.abort(); zones = zones.filter((z) => z.id !== id); await base.efface('zones', id); await caches.delete('zone-' + id); dis(); }

/** Une zone par plan, tant que l'utilisateur la veut et que le plan est calé. Refaite si l'emprise change. */
export async function suisPlan(p) {
  const z = zoneDuPlan(p); if (!p.horsLigne || p.supprime || !p.fini) { if (z) await supprime(z.id); return; }
  const l = tuilesDuPlan(p); if (!l || l.length > MAX_TUILES) return; const s = l.length + ':' + l.at(-1).join('/') + ':' + l[l.length >> 1].join('/'); if (z?.signe === s) { if (z.nom !== p.nom) await note({ ...z, nom: p.nom }); return; }
  if (z) await supprime(z.id); await demande({ id: 'plan-' + p.id, nom: p.nom, plan: p.id, signe: s, tuiles: l });
}
export async function verifiePlans() { for (const z of zones.filter((q) => q.plan && !plan(q.plan))) await supprime(z.id); for (const p of plans()) await suisPlan(p); }

let occupe = false; const arrets = new Map();
export async function travaille() {
  if (occupe || !navigator.onLine) return; occupe = true;
  try { for (;;) { const z = zones.find((q) => q.etat === 'attente'); if (!z || !navigator.onLine) break; await telecharge(z); } } finally { occupe = false; }
}
export const reprends = async () => { for (const z of zones) if (z.etat !== 'ok') { z.etat = 'attente'; } dis(); travaille(); };
async function telecharge(z) {
  const a = new AbortController(); arrets.set(z.id, a); z.etat = 'encours'; await note(z);
  try {
    await adresseTuiles(); for (const r of ['0-255', '256-511', '7680-7935', '8192-8447', '9472-9727']) await police(`Noto Sans Regular/${r}.pbf`, a.signal).catch(() => {});
    const c = await cache(z.id); let i = 0, vu = 0; z.faites = 0; z.octets = 0; /* une reprise ne redemande que ce qui manque */
    await Promise.all(Array.from({ length: FOIS }, async () => { while (i < z.tuiles.length) {
      const t = z.tuiles[i++], k = cleTuile(...t), deja = await c.match(k); if (a.signal.aborted) throw new Error('stop'); let n;
      if (deja) n = +deja.headers.get('x-taille') || 0;
      else { let b; for (let e = 0; ; e++) { try { b = await telechargeTuile(...t, a.signal); break; } catch (x) { if (a.signal.aborted || e > 2 || !navigator.onLine) throw x; await new Promise((ok) => setTimeout(ok, 800 * 2 ** e)); } } n = b.byteLength; await c.put(k, new Response(b, { headers: { 'x-taille': String(n) } })); }
      z.faites++; z.octets += n; if (Date.now() - vu > 400) { vu = Date.now(); dis(); }
    } }));
    z.etat = 'ok';
  } catch (e) { a.abort(); z.etat = e?.name === 'QuotaExceededError' ? 'plein' : 'coupe'; }
  finally { arrets.delete(z.id); if (zone(z.id)) await note(z); else await caches.delete('zone-' + z.id); }
}
addEventListener('online', reprends);
