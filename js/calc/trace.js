/**
 * Tracé modifiable : des points que l'on déplace, reliés par des tronçons.
 * trace = { points:[[lon,lat]…], troncons:[{ mode:'chemin'|'droit'|'garde', pts:[[lon,lat,alt]…] }…], pois:[{lon,lat,name,type}] }
 * Il y a toujours un tronçon de moins que de points.
 */
import { summarize, haversine } from './gpx.js';

export const copie = (t) => JSON.parse(JSON.stringify(t));
export const vide = () => ({ points: [], troncons: [], pois: [] });

/** Simplification (Douglas-Peucker) : indices des points à garder pour rester à moins de `tol` mètres. */
export function indicesUtiles(l, tol) {
  const garde = new Uint8Array(l.length); garde[0] = garde[l.length - 1] = 1; const pile = [[0, l.length - 1]];
  const kx = Math.cos(l[0][1] * Math.PI / 180) * 111320, ky = 110540;
  while (pile.length) {
    const [a, b] = pile.pop(), ax = l[a][0] * kx, ay = l[a][1] * ky, dx = l[b][0] * kx - ax, dy = l[b][1] * ky - ay, n = dx * dx + dy * dy; let m = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const px = l[i][0] * kx - ax, py = l[i][1] * ky - ay, t = n ? Math.max(0, Math.min(1, (px * dx + py * dy) / n)) : 0, d = Math.hypot(px - t * dx, py - t * dy); if (d > m) { m = d; k = i; } }
    if (k > 0) { garde[k] = 1; pile.push([a, k], [k, b]); }
  }
  return [...garde.keys()].filter((i) => garde[i]);
}

/** Un GPX devient modifiable : au plus `max` points à saisir, la forme exacte reste dans les tronçons. */
export function depuisGpx(gpx, max = 60) {
  const l = gpx.segments.flat(); const t = { ...vide(), pois: (gpx.waypoints || []).map((w) => ({ ...w })) };
  if (l.length < 2) { t.points = l.map((p) => [p[0], p[1]]); return t; }
  let tol = 15, k = indicesUtiles(l, tol); while (k.length > max) { tol *= 1.6; k = indicesUtiles(l, tol); }
  t.points = k.map((i) => [l[i][0], l[i][1]]); t.troncons = k.slice(1).map((b, i) => ({ mode: 'garde', pts: l.slice(k[i], b + 1) }));
  return t;
}

export function versGpx(t, nom) {
  const s = []; t.troncons.forEach((x, i) => s.push(...(i ? x.pts.slice(1) : x.pts)));
  return summarize({ name: nom, segments: s.length ? [s] : [], waypoints: t.pois });
}

export const droit = (a, b) => ({ mode: 'droit', pts: [[a[0], a[1], null], [b[0], b[1], null]] });

/** Tronçon et position les plus proches d'un endroit (mètres). */
export function plusProche(t, lon, lat) {
  const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540; let m = { d: Infinity, i: -1, j: -1, pt: null };
  t.troncons.forEach((x, i) => { for (let j = 1; j < x.pts.length; j++) {
    const a = x.pts[j - 1], b = x.pts[j], ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, n = dx * dx + dy * dy, u = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy);
    if (d < m.d) m = { d, i, j, pt: [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] != null && b[2] != null ? a[2] + u * (b[2] - a[2]) : null] };
  } });
  return m;
}

/** Coupe un tronçon en deux sans changer la forme du tracé. Renvoie le numéro du nouveau point. */
export function insere(t, { i, j, pt }) {
  const x = t.troncons[i], a = [...x.pts.slice(0, j), pt], b = [pt, ...x.pts.slice(j)];
  t.points.splice(i + 1, 0, [pt[0], pt[1]]); t.troncons.splice(i, 1, { ...x, pts: a }, { ...x, pts: b }); return i + 1;
}

/** Retire un point. Renvoie le numéro du tronçon à recalculer, ou -1. */
export function retire(t, i) {
  t.points.splice(i, 1);
  if (!t.troncons.length) return -1;
  if (i === 0) { t.troncons.shift(); return -1; }
  if (i === t.points.length) { t.troncons.pop(); return -1; }
  t.troncons.splice(i - 1, 2, droit(t.points[i - 1], t.points[i])); return i - 1;
}

/** Distance (m) depuis le départ jusqu'au point du tracé le plus proche. */
export const avancement = (gpx, lon, lat) => plusPres(gpx, lon, lat).le;
/** Point du tracé le plus proche : { d : écart, le : distance depuis le départ }. */
export function plusPres(gpx, lon, lat) {
  const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540; let s = 0, m = { d: Infinity, le: 0 };
  for (const l of gpx.segments) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, n = dx * dx + dy * dy, u = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy), g = haversine(a, b);
    if (d < m.d) m = { d, le: s + u * g }; s += g;
  }
  return m;
}

/**
 * Où en est-on sur le tracé ? Quand il repasse au même endroit (boucle, aller-retour), on garde le passage qui prolonge le chemin déjà fait.
 * @param avant distance déjà parcourue (0 au départ). Renvoie { metres : écart au tracé, fait }.
 */
export function progression(gpx, lon, lat, avant = 0, precision = 10) {
  const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540, c = []; let s = 0, min = Infinity, creux = null;
  for (const l of gpx.segments) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, n = dx * dx + dy * dy, u = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy), g = haversine(a, b), fait = s + u * g;
    if (creux && fait - creux.fait < 30) { if (d < creux.d) Object.assign(creux, { d, fait }); } else { creux = { d, fait }; c.push(creux); } if (d < min) min = d; s += g;
  }
  const proches = c.filter((q) => q.d <= min + Math.max(25, precision)); let top = null, note = Infinity;
  for (const q of proches) { const e = q.fait - avant, k = q.d + (e >= 0 ? e : -e * 1.5) * .05; if (k < note) { note = k; top = q; } }
  return { metres: min, fait: top ? top.fait : 0 };
}

/** Montée restante (m) après une distance du profil, sans compter le bruit de moins de 2 m. */
export function montee(pr, depuis = 0, jusqua = Infinity) { let m = 0, bas = null; for (const [d, a] of pr || []) { if (d < depuis) continue; if (d > jusqua) break; if (bas == null) bas = a; else if (Math.abs(a - bas) >= 2) { if (a > bas) m += a - bas; bas = a; } } return m; }

/** Point du tracé à une distance du départ : [lon, lat, altitude|null]. */
export function pointA(gpx, m) {
  let s = 0, z = null; for (const l of gpx.segments) for (let i = 0; i < l.length; i++) { if (i) { const d = haversine(l[i - 1], l[i]); if (s + d >= m) { const u = d ? (m - s) / d : 0, a = l[i - 1], b = l[i]; return [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] != null && b[2] != null ? a[2] + u * (b[2] - a[2]) : null]; } s += d; } z = l[i]; } return z;
}
/** Bornes tous les `pas` mètres : { lon, lat, n }. Le départ n'en a pas. */
export function bornes(gpx, pas = 1000) {
  const o = []; let s = 0, n = 1; for (const l of gpx.segments) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = haversine(a, b); while (d && s + d >= n * pas) { const u = (n * pas - s) / d; o.push({ lon: a[0] + u * (b[0] - a[0]), lat: a[1] + u * (b[1] - a[1]), n: n++ }); } s += d; } return o;
}
/** Altitude et pente (%) à une distance du profil, la pente étant prise sur une centaine de mètres. */
export function altitudeA(pr, m, large = 60) {
  const a = (d) => { let i = pr.findIndex((q) => q[0] >= d); if (i < 0) return pr.at(-1)[1]; if (!i) return pr[0][1]; const [x, u] = pr[i - 1], [y, v] = pr[i]; return y > x ? u + (v - u) * (d - x) / (y - x) : v; }, g = Math.max(pr[0][0], m - large), h = Math.min(pr.at(-1)[0], m + large);
  return { alt: a(m), pente: h > g ? 100 * (a(h) - a(g)) / (h - g) : 0 };
}

/* ---- gestes de l'éditeur ---- */
/** Revient au départ par le même chemin. */
export function allerRetour(t) { const n = t.points.length; if (n < 2) return false; t.troncons.push(...copie(t.troncons).reverse().map((x) => ({ ...x, pts: x.pts.reverse() }))); t.points.push(...t.points.slice(0, n - 1).reverse().map((p) => [...p])); return true; }

/** Retourne un tracé : dernier point d'abord. */
export const inverseGpx = (g) => summarize({ ...g, segments: g.segments.map((l) => [...l].reverse()).reverse() });
export const inverseTrace = (t) => ({ ...t, points: [...t.points].reverse(), troncons: t.troncons.map((x) => ({ ...x, pts: [...x.pts].reverse() })).reverse() });

/** Profil : [distance, altitude] ; null si l'altitude manque. */
export function profil(gpx) {
  const o = []; let s = 0; for (const l of gpx?.segments || []) l.forEach((p, i) => { if (i) s += haversine(l[i - 1], p); if (p[2] != null) o.push([s, p[2]]); });
  return o.length > 1 ? o : null;
}
