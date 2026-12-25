/** Services en ligne libres, sans clé : recherche de lieux (Photon), chemins (BRouter), altitude (Terrarium). */
import { CONFIG } from '../config.js';
import { toile } from './images.js';

const attend = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function prend(u, ms = 15000) {
  let r; try { r = await fetch(u, { signal: AbortSignal.timeout(ms) }); } catch { throw Object.assign(new Error('reseau'), { code: 'reseau' }); }
  if (!r.ok) throw Object.assign(new Error(String(r.status)), { code: r.status === 429 ? 'quota' : 'refus' }); return r;
}
/** Lieux du monde entier. `pres` : {lon,lat} pour préférer les lieux proches. */
export async function chercheLieux(q, { pres, n = 6 } = {}) {
  const u = new URL(CONFIG.recherche); u.searchParams.set('q', q); u.searchParams.set('limit', n); if (pres) { u.searchParams.set('lon', pres.lon.toFixed(3)); u.searchParams.set('lat', pres.lat.toFixed(3)); }
  const j = await (await prend(u)).json();
  return (j.features || []).map(({ properties: p, geometry: g }) => ({ nom: p.name || p.street || p.city || q, detail: [p.city, p.state, p.country].filter((x, i, l) => x && x !== p.name && l.indexOf(x) === i).join(', '), lon: g.coordinates[0], lat: g.coordinates[1], boite: p.extent }));
}
/** Lieux dont le nom ressemble à chacun des textes lus sur un plan. Le service refuse les demandes trop rapprochées : on les espace. */
const NATURE = ['place', 'natural:peak', 'natural:saddle', 'natural:water', 'natural:glacier', 'tourism:alpine_hut'];
export async function lieuxDesNoms(noms, avance = () => {}, budget = 30000) {
  const o = noms.map(() => []), fin = Date.now() + budget; let rate = 0; for (const [i, q] of noms.entries()) {
    const reste = fin - Date.now(); if (reste < 500 || rate > 2) break; /* service lent ou saturé : on fait avec ce qu'on a */
    const u = new URL(CONFIG.recherche); u.searchParams.set('q', q); u.searchParams.set('limit', 15); NATURE.forEach((t) => u.searchParams.append('osm_tag', t)); let l = null;
    for (let k = 0; k < 2 && !l; k++) { await attend(300 + k * 1200); l = await prend(u, Math.min(4500, reste)).then((r) => r.json()).then((j) => (j.features || []).map(({ properties: p, geometry: g }) => ({ nom: p.name || '', lon: g.coordinates[0], lat: g.coordinates[1] }))).catch(() => null); }
    if (l) { o[i] = l; rate = 0; } else rate++; avance((i + 1) / noms.length);
  }
  if (rate > 2 && !o.some((x) => x.length)) throw Object.assign(new Error('reseau'), { code: 'reseau' }); return o;
}
/** Cherche une liste de noms sans presser le service. */
export async function situe(noms, pres) { const o = []; for (const n of noms) { o.push(await chercheLieux(n, { pres, n: 5 }).catch((e) => { if (e.code === 'reseau') throw e; return []; })); await attend(120); } return o; }

/** Chemin à pied entre deux points : [[lon,lat,alt]…]. */
export async function chemin(a, b) {
  const u = `${CONFIG.chemins}?lonlats=${a[0].toFixed(6)},${a[1].toFixed(6)}%7C${b[0].toFixed(6)},${b[1].toFixed(6)}&alternativeidx=0&format=geojson&profile=`;
  let r; try { r = await prend(u + 'hiking-mountain'); } catch (e) { if (e.code !== 'refus') throw e; r = await prend(u + 'trekking').catch((x) => { throw Object.assign(x, { code: x.code === 'refus' ? 'chemin' : x.code }); }); }
  const l = (await r.json().catch(() => null))?.features?.[0]?.geometry?.coordinates; if (!l?.length) throw Object.assign(new Error('chemin'), { code: 'chemin' });
  return [[a[0], a[1], l[0][2] ?? null], ...l.map((p) => [p[0], p[1], p[2] ?? null]), [b[0], b[1], l.at(-1)[2] ?? null]];
}

const tuiles = new Map();
async function tuileAltitude(x, y, z) {
  const k = `${z}/${x}/${y}`; if (!tuiles.has(k)) { if (tuiles.size > 40) tuiles.clear(); tuiles.set(k, (async () => { const b = await (await prend(`${CONFIG.altitude}/${k}.png`)).blob(), i = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = toile(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, 256, 256).data; })()); tuiles.get(k).catch(() => tuiles.delete(k)); }
  return tuiles.get(k);
}
export async function altitude(lon, lat, z = 12) {
  const n = 2 ** z * 256, r = lat * Math.PI / 180, X = (lon + 180) / 360 * n - .5, Y = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n - .5, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
  const v = async (x, y) => { const d = await tuileAltitude(Math.floor(x / 256), Math.floor(y / 256), z), o = (((y % 256) + 256) % 256 * 256 + ((x % 256) + 256) % 256) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
  const [a, b, c, d] = await Promise.all([v(x0, y0), v(x0 + 1, y0), v(x0, y0 + 1), v(x0 + 1, y0 + 1)]); return Math.round(((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) * 10) / 10;
}
/** Remplit les altitudes manquantes ; ajoute des points sur les longues lignes droites pour voir le relief. */
export async function remplitAltitudes(pts, pas = 120) {
  const o = []; for (let i = 0; i < pts.length; i++) { if (i) { const a = pts[i - 1], b = pts[i], d = Math.hypot((b[0] - a[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * 110540), k = Math.min(60, Math.floor(d / pas)); for (let j = 1; j <= k; j++) o.push([a[0] + (b[0] - a[0]) * j / (k + 1), a[1] + (b[1] - a[1]) * j / (k + 1), null]); } o.push([...pts[i]]); }
  for (const p of o) if (p[2] == null) p[2] = await altitude(p[0], p[1]); return o;
}
