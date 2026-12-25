/** Cartes gardées sur l'appareil : pays entiers, zones choisies et alentours des plans. Un « paquet » = un fichier, repris là où il s'est arrêté. */
import * as base from './base.js';
import { CONFIG } from '../config.js';
import { polices } from './carte.js';
import { emprise, plans, plan } from './plans.js';
import { bandesBoite, bandesPays, compte, boiteDe } from './calc/paquet.js';
import { keepScreenOn } from './capteurs.js';
import { langue } from './langues.js';

let zones = []; const ecoute = new Set(); export const surZones = (f) => { ecoute.add(f); return () => ecoute.delete(f); }; const dis = () => ecoute.forEach((f) => f());

/* ---- le travailleur qui lit et écrit les fichiers ---- */
let w, n = 0; const attentes = new Map();
function demandeW(m, avance) {
  if (!w) { w = new Worker(new URL('./cartes.worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: d }) => { const a = attentes.get(d.n); if (!a) return; if (d.p) return a.avance?.(d.p); attentes.delete(d.n); if (d.e) a.ko(Object.assign(new Error(d.m), { code: d.e })); else a.ok(d.r); }; w.onerror = (e) => { console.warn('cartes', e.message); for (const a of attentes.values()) a.ko(Object.assign(new Error('cartes'), { code: 'stockage' })); attentes.clear(); w = null; }; }
  return new Promise((ok, ko) => { attentes.set(++n, { ok, ko, avance }); w.postMessage({ ...m, n, source: CONFIG.monde }); });
}
/** Tuile gardée, ou null. */
export async function tuileGardee(z, x, y) { const ids = zones.filter((q) => q.etat === 'ok').map((q) => q.id); if (!ids.length) return null; const r = await demandeW({ acte: 'lis', z, x, y, ids }).catch(() => null); return r?.data ?? null; }

export async function charge() {
  zones = await base.tous('zones'); for (const z of zones.filter((q) => q.tuiles)) { zones.splice(zones.indexOf(z), 1); await base.efface('zones', z.id); } /* anciennes zones, avant les pays */
  if (globalThis.caches) for (const k of await caches.keys().catch(() => [])) if (k.startsWith('zone-') || k === 'polices') caches.delete(k);
}
const rang = { pays: 0, zone: 1, plan: 2 }; export const listeZones = () => [...zones].sort((a, b) => rang[a.genre] - rang[b.genre] || b.cree - a.cree);
export const zone = (id) => zones.find((z) => z.id === id);
/** Au moins une carte complète est-elle gardée ici ? */
export const zoneIci = () => zones.some((z) => z.etat === 'ok');
export const zoneDuPlan = (p) => zone('plan-' + p.id);
export const marge = (b, m = .12) => { const dx = Math.max((b[2] - b[0]) * m, .008), dy = Math.max((b[3] - b[1]) * m, .006); return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy]; };

/** Toutes les tuiles gardées à un zoom donné : [z, x, y]. */
export function tuilesGardees(z) { const s = new Map(); for (const q of zones.filter((k) => k.etat === 'ok')) for (const [y, l] of (q.forme ? bandesPays(q.forme) : bandesBoite(q.boite))(z)) for (const [a, b] of l) for (let x = a; x <= b; x++) s.set(x + '/' + y, [z, x, y]); return [...s.values()]; }

/* ---- pays ---- */
let formes; export const MAX_PAYS = 27000; /* au-delà, une zone au choix est plus raisonnable */
const chargeFormes = () => (formes ??= fetch(new URL('./pays.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('pays'); return r.json(); }).catch((e) => { formes = null; throw Object.assign(e, { code: 'reseau' }); }));
export async function pays() { const f = await chargeFormes(), N = new Intl.DisplayNames([langue()], { type: 'region' }); return Object.entries(f).map(([c, [taille]]) => ({ c, nom: N.of(c) || c, grand: taille > MAX_PAYS })).sort((a, b) => a.nom.localeCompare(b.nom, langue())); }
export const nomPays = (c) => new Intl.DisplayNames([langue()], { type: 'region' }).of(c) || c;
export const boitePays = async (c) => boiteDe(bandesPays((await chargeFormes())[c][1]));
const ciblePays = async (c) => ({ forme: (await chargeFormes())[c][1] });
export const taillePays = async (c) => (await demandeW({ acte: 'taille', cible: await ciblePays(c) })).octets;
export const tailleBoite = async (b) => (await demandeW({ acte: 'taille', cible: { boite: b } })).octets;
/** Estimation sans réseau, pour le cadre qu'on déplace. */
export const KO_TUILE = 28, MAX_ZONE = 400000; export const tuilesBoite = (b) => compte(bandesBoite(b)); export const enMo = (t) => Math.max(1, Math.round(t * KO_TUILE / 1000 + 4));

/** Le plan est-il déjà couvert par un pays ou une zone gardés ? */
const couvre = (z, b) => { if (z.etat !== 'ok' || z.genre === 'plan') return false; if (z.boite) return z.boite[0] <= b[0] && z.boite[1] <= b[1] && z.boite[2] >= b[2] && z.boite[3] >= b[3]; const f = bandesPays(z.forme), p = f(11); for (const [y, l] of bandesBoite(b)(11)) { const g = p.get(y); if (!g || !l.every(([a, c]) => g.some(([u, v]) => u <= a && v >= c))) return false; } return true; };
export function garde(p) { const z = zoneDuPlan(p); if (z) return z; const e = emprise(p); return e ? zones.find((q) => couvre(q, e)) || null : null; }
export const dansPaquet = (p) => { const e = emprise(p); return e && zones.find((q) => couvre(q, e)); };

/* ---- téléchargements, un à la fois ---- */
async function note(z) { const i = zones.findIndex((q) => q.id === z.id); if (i < 0) zones.push(z); else zones[i] = z; await base.ecrit('zones', z); dis(); }
export async function demande(o) { const z = { cree: Date.now(), octets: 0, total: 0, fait: 0, etat: 'attente', genre: 'zone', ...o }; await note(z); navigator.storage?.persist?.().catch(() => {}); travaille(); return z; }
export async function demandePays(c, total = 0) { if (zone('pays-' + c)) return; return demande({ id: 'pays-' + c, genre: 'pays', nom: nomPays(c), pays: c, total, ...(await ciblePays(c)) }); }
export async function supprime(id) { w?.postMessage({ stop: id }); zones = zones.filter((z) => z.id !== id); await base.efface('zones', id); dis(); await demandeW({ acte: 'efface', id }).catch(() => {}); }
export async function pause(id) { const z = zone(id); if (!z || z.etat === 'ok') return; z.etat = 'pause'; w?.postMessage({ stop: id }); await note(z); }
export async function relance(id) { const z = zone(id); if (!z) return; z.etat = 'attente'; await note(z); travaille(); }
export const place = async () => { const e = await navigator.storage?.estimate?.().catch(() => null); return e?.quota ? e.quota - e.usage : Infinity; };

/** Une zone par plan, tant que l'utilisateur la veut et qu'aucun pays gardé ne la couvre. Refaite si l'emprise change. */
export async function suisPlan(p) {
  const z = zoneDuPlan(p), e = emprise(p); if (!p.horsLigne || p.supprime || !p.fini || !e || dansPaquet(p)) { if (z) await supprime(z.id); return; }
  const b = marge(e); if (tuilesBoite(b) > MAX_ZONE) return; const s = b.map((v) => v.toFixed(4)).join(); if (z?.signe === s) { if (z.nom !== p.nom) await note(Object.assign(z, { nom: p.nom })); return; }
  if (z) await supprime(z.id); await demande({ id: 'plan-' + p.id, genre: 'plan', nom: p.nom, plan: p.id, signe: s, boite: b });
}
export async function verifiePlans() { for (const z of zones.filter((q) => q.plan && !plan(q.plan))) await supprime(z.id); for (const p of plans()) await suisPlan(p); }

let occupe = false;
export async function travaille() {
  if (occupe || !navigator.onLine) return; occupe = true; let veille;
  try { for (;;) { const z = zones.find((q) => q.etat === 'attente'); if (!z || !navigator.onLine) break; veille ??= keepScreenOn(); await telecharge(z); } } finally { occupe = false; veille?.(); }
}
export const reprends = async () => { for (const z of zones) if (!['ok', 'pause'].includes(z.etat)) z.etat = 'attente'; dis(); travaille(); };
async function telecharge(z) {
  z.etat = 'encours'; await note(z);
  try {
    await polices(); let vu = 0; const r = await demandeW({ acte: 'telecharge', id: z.id, cible: z.forme ? { forme: z.forme } : { boite: z.boite }, fait: z.fait, version: z.version }, (p) => { Object.assign(z, p); if (p.fait != null && zone(z.id)) base.ecrit('zones', { ...z }); if (Date.now() - vu > 250) { vu = Date.now(); dis(); } });
    Object.assign(z, { octets: r.octets, total: r.octets, version: r.version, etat: 'ok', prepare: null });
  } catch (e) {
    if (e.code === 'version') Object.assign(z, { fait: 0, version: '', octets: 0, etat: (z.essais = (z.essais || 0) + 1) > 3 ? 'coupe' : 'attente' }); /* la carte du monde a été mise à jour pendant la copie */
    else if (z.etat !== 'pause') z.etat = { plein: 'plein', stockage: 'refus' }[e.code] || 'coupe'; if (e.code !== 'stop') console.warn('zone', e);
  }
  if (zone(z.id)) { await note(z); if (z.etat === 'ok' && z.genre !== 'plan') for (const p of plans()) await suisPlan(p); }
}
addEventListener('online', reprends);
