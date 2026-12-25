/** Les plans : une seule source pour tous les écrans. Les images sont rangées à part pour garder la liste légère. */
import * as base from './base.js';
import { caler, traitSurCarte } from './calc/calage.js';
import { summarize } from './calc/gpx.js';
import { imageCornersLonLat } from './calc/georef.js';

export const COULEURS = ['#17713a', '#0f6f75', '#2456c9', '#b4500b', '#5b3fc4'];
export const JOURS_CORBEILLE = 30;
let tous = []; const minis = new Map(); const ecoute = new Set();
export const surChangement = (f) => ecoute.add(f);

export async function charge() {
  tous = await base.tous('plans'); for (const p of tous) if (figeTrait(p)) await base.ecrit('plans', p);
  for (const p of tous) if (p.supprime && Date.now() - p.supprime > JOURS_CORBEILLE * 864e5) await effacePourDeBon(p.id);
}
const tri = (a, b) => b.modif - a.modif;
export const plans = () => tous.filter((p) => !p.supprime).sort(tri);
export const corbeille = () => tous.filter((p) => p.supprime).sort((a, b) => b.supprime - a.supprime);
export const plan = (id) => tous.find((p) => p.id === id && !p.supprime);
export const existe = (id) => tous.find((p) => p.id === id);
export function nomUnique(nom, sauf) { let n = nom, i = 2; while (tous.some((p) => !p.supprime && p.id !== sauf && p.nom === n)) n = `${nom} (${i++})`; return n; }

/** Enregistre un plan. `silence` : reçu de Drive, la date n'est pas changée. */
export async function garde(p, { silence = false } = {}) {
  figeTrait(p); if (!silence) p.modif = Date.now(); const i = tous.findIndex((q) => q.id === p.id); if (i < 0) tous.push(p); else tous[i] = p;
  await base.ecrit('plans', p); if (!silence) ecoute.forEach((f) => f(p));
}
export async function cree(o) {
  const p = { id: crypto.randomUUID(), couleur: COULEURS[tous.length % COULEURS.length], cree: Date.now(), points: [], coins: null, quarts: 0, photo: null, taille: null, gpx: null, fini: false, horsLigne: true, supprime: null, ...o };
  p.nom = nomUnique((o.nom || '').trim() || 'Plan'); await garde(p); return p;
}
export const fichier = (id, n) => base.lit('fichiers', `${id}/${n}`);
export async function gardeFichier(id, n, blob) { await base.ecrit('fichiers', blob, `${id}/${n}`); if (n === 'mini') oublieMini(id); }
const oublieMini = (id) => { const u = minis.get(id); if (u) URL.revokeObjectURL(u); minis.delete(id); };
export async function mini(id) { if (!minis.has(id)) { const b = await fichier(id, 'mini'); if (!b) return null; if (!minis.has(id)) minis.set(id, URL.createObjectURL(b)); } return minis.get(id); }

export const jette = (p) => { p.supprime = Date.now(); return garde(p); };
export const restaure = (p) => { p.supprime = null; p.nom = nomUnique(p.nom, p.id); return garde(p); };
export async function effacePourDeBon(id) { tous = tous.filter((p) => p.id !== id); oublieMini(id); await base.efface('plans', id); for (const n of ['photo', 'plan', 'mini']) await base.efface('fichiers', `${id}/${n}`); }

/* ---- état d'un plan ---- */
export const aPhoto = (p) => !!p.photo;
export const estCale = (p) => !aPhoto(p) ? !!p.gpx : !!caler(p);
/** Où reprendre un plan pas fini. */
export const etape = (p) => p.fini && estCale(p) ? 'navigation' : !aPhoto(p) ? 'navigation' : !p.taille ? 'coins' : estCale(p) ? 'verif' : 'calage';

/** Les anciennes versions lisaient le tracé par l'IA. Sur un plan terminé, il devient un GPX ordinaire que plus rien ne modifie. Un GPX retiré par l'utilisateur le reste. */
function figeTrait(p) {
  if (!p.fini || p.gpxRetire || !(p.trait || p.gpxIA)) return false;
  if (p.trait && (p.gpxIA || !p.gpx?.segments.length)) { if (!caler(p)) return false; const l = traitSurCarte(p); if (l.length) p.gpx = summarize({ name: p.nom, segments: l, waypoints: p.gpx?.waypoints || [] }); }
  delete p.trait; delete p.gpxIA; return true;
}

/* ---- points posés à la main, avec ou sans tracé ---- */
export async function ajoutePoint(p, w) { p.gpx = summarize({ name: p.nom, segments: [], waypoints: [], ...p.gpx, ...{ waypoints: [...(p.gpx?.waypoints || []), w] } }); p.edit?.pois.push({ ...w }); await garde(p); }
/** Le même contenu sans le tracé : les points marqués restent. */
export const sansTrace = (g) => (g?.waypoints.length ? summarize({ ...g, segments: [] }) : null);
export async function retirePoint(p, i) {
  const [w] = p.gpx.waypoints.splice(i, 1), meme = (q) => q.lon === w.lon && q.lat === w.lat && q.name === w.name, k = p.edit ? p.edit.pois.findIndex(meme) : -1; if (k >= 0) p.edit.pois.splice(k, 1);
  p.gpx = p.gpx.segments.length || p.gpx.waypoints.length ? summarize(p.gpx) : null; await garde(p); return w;
}
/** Emprise [ouest, sud, est, nord] : photo calée et tracé réunis. */
export function emprise(p) {
  const f = aPhoto(p) && caler(p), l = f ? imageCornersLonLat(f.matrix, p.taille.l, p.taille.h) : []; if (p.gpx) l.push([p.gpx.bbox[0], p.gpx.bbox[1]], [p.gpx.bbox[2], p.gpx.bbox[3]]);
  if (!l.length) return null; const x = l.map((a) => a[0]), y = l.map((a) => a[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}
