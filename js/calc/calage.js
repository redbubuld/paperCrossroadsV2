/**
 * Calage du plan sur la carte.
 * Un point commun = { p:[x,y] dans la photo d'origine (0 à 1), gps:{lon,lat} }.
 * Garder les points dans la photo d'origine permet de corriger les coins ou de tourner le plan sans les perdre.
 */
import { homographyFromPoints, applyHomography } from './homography.js';
import { fitTransform, pixelToLonLat, haversine } from './georef.js';

/** Quadrilatère (en pixels de la photo) dont le premier coin est le haut-gauche du plan remis à l'endroit. */
export function coinsTournes(coins, quarts = 0) { const k = ((quarts % 4) + 4) % 4; return coins.map((_, i) => coins[(i - k + 4) % 4]); }

/** Passage photo (0 à 1) → pixels du plan redressé, et retour. */
export function passages(plan) {
  const q = coinsTournes(plan.coins, plan.quarts), { l, h } = plan.taille, r = [{ x: 0, y: 0 }, { x: l, y: 0 }, { x: l, y: h }, { x: 0, y: h }];
  const A = homographyFromPoints(q, r), B = homographyFromPoints(r, q), { l: L, h: H } = plan.photo;
  if (!A || !B) return null;
  return {
    versPlan: ([x, y]) => { const p = applyHomography(A, x * L, y * H); return [p.x, p.y]; },
    versPhoto: ([x, y]) => { const p = applyHomography(B, x, y); return [p.x / L, p.y / H]; },
  };
}

const reperes = (points, versPlan) => points.map(({ p, gps }) => { const [x, y] = versPlan(p); return { pixel: { x, y }, gps }; });

/** Matrice plan redressé → carte, ou null s'il manque des points. */
export function caler(plan) {
  if (!plan.taille || (plan.points?.length ?? 0) < 2) return null;
  const t = passages(plan); if (!t) return null;
  const f = fitTransform(reperes(plan.points, t.versPlan), plan.points.length > 2 ? plan.modele || 'auto' : 'auto');
  return f && Number.isFinite(f.matrix.a) && f.metersPerPixel > 1e-4 ? f : null;
}

const moyenne = (e) => Math.sqrt(e.reduce((s, x) => s + x * x, 0) / e.length);

/** Chaque point est comparé à l'endroit prévu par les autres : c'est une vraie mesure, pas l'erreur de l'ajustement. */
function ecarts(r) {
  return r.map((p, i) => {
    const f = fitTransform(r.filter((_, k) => k !== i), r.length > 6 ? 'affine' : 'similarity'); if (!f) return 0;
    const g = pixelToLonLat(f.matrix, p.pixel.x, p.pixel.y); return haversine(g.lat, g.lon, p.gps.lat, p.gps.lon);
  });
}

/**
 * Précision en mètres, et numéro du point qui semble mal placé (-1 sinon).
 * null avec moins de 3 points : rien ne permet de vérifier.
 */
export function precision(plan) {
  if (!plan.taille || (plan.points?.length ?? 0) < 3) return null;
  const t = passages(plan); if (!t) return null;
  const r = reperes(plan.points, t.versPlan), m = moyenne(ecarts(r)), f = fitTransform(r, 'similarity');
  const seuil = f ? Math.max(20, f.metersPerPixel * Math.max(plan.taille.l, plan.taille.h) * .012) : 20; let faux = -1;
  if (r.length > 3 && m > seuil) {
    const sans = r.map((_, i) => moyenne(ecarts(r.filter((_, k) => k !== i)))), min = Math.min(...sans);
    if (min < m / 2) faux = sans.indexOf(min);
  }
  return { metres: m, faux, mauvais: m > seuil };
}

/** Arrondi lisible : 5 m sous 100 m, 10 m sous 1 km, 100 m au-delà. */
export const arrondi = (m) => { const p = m < 100 ? 5 : m < 1000 ? 10 : 100; return Math.max(5, Math.round(m / p) * p); };

/**
 * Calage à partir de noms de lieux lus sur le plan. Un nom peut désigner plusieurs endroits, et l'IA peut se tromper :
 * on cherche la position qui met d'accord le plus de lieux, puis on écarte les autres.
 * @param lieux [{ nom, p:[x,y] photo 0-1, candidats:[{lon,lat}] }]
 * @returns [{ p, gps, nom }] ou [] si moins de 3 lieux s'accordent
 */
export function calerParLieux(lieux, plan) {
  const t = passages(plan); if (!t) return [];
  const L = lieux.filter((l) => l.candidats.length).map((l) => { const [x, y] = t.versPlan(l.p); return { ...l, pixel: { x, y } }; });
  const cote = Math.max(plan.taille.l, plan.taille.h); let mieux = null;
  const accord = (f) => {
    const tol = Math.max(60, f.metersPerPixel * cote * .03), bons = []; let somme = 0;
    for (const l of L) {
      const g = pixelToLonLat(f.matrix, l.pixel.x, l.pixel.y); let d = Infinity, c = null;
      for (const k of l.candidats) { const e = haversine(g.lat, g.lon, k.lat, k.lon); if (e < d) { d = e; c = k; } }
      if (d < tol) { bons.push({ pixel: l.pixel, gps: { lon: c.lon, lat: c.lat }, p: l.p, nom: l.nom }); somme += d / tol; }
    }
    return { bons, note: bons.length - somme / Math.max(1, bons.length) };
  };
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    if (Math.hypot(L[i].pixel.x - L[j].pixel.x, L[i].pixel.y - L[j].pixel.y) < cote * .12) continue;
    for (const a of L[i].candidats) for (const b of L[j].candidats) {
      const f = fitTransform([{ pixel: L[i].pixel, gps: a }, { pixel: L[j].pixel, gps: b }], 'similarity');
      if (!f || f.metersPerPixel * cote < 200 || f.metersPerPixel * cote > 4e5) continue;
      const r = accord(f); if (!mieux || r.note > mieux.note) mieux = r;
    }
  }
  if (!mieux || mieux.bons.length < 3) return [];
  for (let k = 0; k < 3; k++) { const f = fitTransform(mieux.bons, 'similarity'), r = f && accord(f); if (!r || r.note <= mieux.note) break; mieux = r; }
  return mieux.bons.map(({ p, gps, nom }) => ({ p, gps, nom }));
}

/** Trait lu dans la photo (0 à 1) → lignes [lon, lat, null] sur la carte. */
export function traitSurCarte(plan) {
  const f = caler(plan), t = f && passages(plan); if (!t || !plan.trait?.length) return [];
  return plan.trait.map((l) => l.map((p) => { const [x, y] = t.versPlan(p), g = pixelToLonLat(f.matrix, x, y); return [g.lon, g.lat, null]; })).filter((l) => l.length > 1);
}
