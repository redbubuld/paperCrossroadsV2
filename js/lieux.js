/** Lieux utiles (eau, abris…) et recherche de noms, lus dans la carte OpenStreetMap elle-même : marche aussi avec une carte gardée, sans réseau. */
import { T } from './langues.js';
import { litTuile } from './calc/mvt.js';
import { haversine } from './calc/gpx.js';
import { plat, ressemble } from './calc/noms.js';
import { tuile } from './carte.js';
import { tuilesGardees, tuileGardee } from './horsligne.js';

const V = '#17713a', O = '#b4500b', B = '#2456c9', P = '#5b3fc4', R = '#a3261e', E = '#0f6f75', S = '#4a4b45';
/* `poi` : type gardé quand on ajoute ce lieu au plan */
export const genres = () => [
  { id: 'eau', icone: 'water_drop', nom: T('Eau potable'), couleur: E, poi: 'water', si: { amenity: ['drinking_water', 'water_point'] } },
  { id: 'abri', icone: 'cottage', nom: T('Abris et refuges'), couleur: V, poi: '', si: { amenity: ['shelter'], tourism: ['alpine_hut', 'wilderness_hut'] } },
  { id: 'wc', icone: 'wc', nom: T('Toilettes'), couleur: B, poi: '', si: { amenity: ['toilets'] } },
  { id: 'vue', icone: 'visibility', nom: T('Points de vue'), couleur: P, poi: 'viewpoint', si: { tourism: ['viewpoint'] } },
  { id: 'repos', icone: 'deck', nom: T('Pique-nique'), couleur: V, poi: 'food', si: { tourism: ['picnic_site'], leisure: ['picnic_table'] } },
  { id: 'manger', icone: 'restaurant', nom: T('Manger et boire'), couleur: O, poi: 'food', si: { amenity: ['restaurant', 'cafe', 'pub', 'bar', 'fast_food', 'biergarten', 'food_court'], shop: ['bakery', 'supermarket', 'convenience'] } },
  { id: 'dormir', icone: 'camping', nom: T('Dormir'), couleur: S, poi: '', si: { tourism: ['camp_site', 'caravan_site', 'hostel', 'hotel', 'guest_house', 'chalet', 'motel'] } },
  { id: 'secours', icone: 'medical_services', nom: T('Secours et pharmacies'), couleur: R, poi: 'first_aid', si: { emergency: ['defibrillator', 'phone'], highway: ['emergency_access_point'], amenity: ['hospital', 'clinic', 'doctors', 'pharmacy'] } },
  { id: 'transport', icone: 'directions_bus', nom: T('Bus et trains'), couleur: B, poi: '', si: { kind: ['station', 'halt', 'bus_stop', 'bus_station', 'tram_stop', 'aerialway_station', 'ferry_terminal'] } },
];
export const genreDe = (props, l = genres()) => l.find((g) => Object.entries(g.si).some(([k, v]) => v.includes(props[k])));

const Z = 14, N = 2 ** Z, X = (lon) => (lon + 180) / 360 * N, Y = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N, LON = (x, n = N) => x / n * 360 - 180, LAT = (y, n = N) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
const lues = new Map(); /* lieux déjà lus, tuile par tuile */
async function lisTuile(x, y) {
  const k = x + '/' + y; if (!lues.has(k)) { const f = tuile(Z, x, y, AbortSignal.timeout(15000)).then((b) => (b.byteLength ? litTuile(b, ['pois', 'public_transport'], true).map((o) => { const [a, c] = milieu(o.lignes); return { lon: LON(x + a / o.taille), lat: LAT(y + c / o.taille), nom: o.props.name || '', props: o.props }; }) : [])); lues.set(k, f); f.catch(() => lues.delete(k)); }
  return lues.get(k);
}
const milieu = (l) => { const p = l.flat(); return [p.reduce((s, q) => s + q[0], 0) / (p.length || 1), p.reduce((s, q) => s + q[1], 0) / (p.length || 1)]; };
export const MAX_TUILES = 140;
/** Tuiles qui longent un tracé, ou qui couvrent une boîte. */
function autour({ gpx, boite, pres }) {
  const s = new Map(), met = (x, y) => s.set(x + '/' + y, [x, y]); 
  if (gpx?.segments.length) { for (const l of gpx.segments) for (let i = 0; i < l.length; i++) { const a = l[Math.max(0, i - 1)], b = l[i], n = Math.max(1, Math.ceil(Math.hypot(X(b[0]) - X(a[0]), Y(b[1]) - Y(a[1])) * 4)); for (let k = 1; k <= n; k++) { const x = X(a[0] + (b[0] - a[0]) * k / n), y = Y(a[1] + (b[1] - a[1]) * k / n); for (const d of [-.2, .2]) for (const e of [-.2, .2]) met(Math.floor(x + d), Math.floor(y + e)); } } }
  else if (boite) for (let x = Math.floor(X(boite[0])); x <= X(boite[2]); x++) for (let y = Math.floor(Y(boite[3])); y <= Y(boite[1]); y++) met(x, y);
  const l = [...s.values()], c = pres && [X(pres.longitude), Y(pres.latitude)]; if (c) l.sort((a, b) => Math.hypot(a[0] + .5 - c[0], a[1] + .5 - c[1]) - Math.hypot(b[0] + .5 - c[0], b[1] + .5 - c[1])); return l.slice(0, MAX_TUILES);
}
/** Lieux utiles le long du tracé, ou dans la boîte du plan : { lon, lat, nom, genre }. Lève 'reseau' si aucune tuile ne se lit. */
export async function lieuxUtiles(o, ids) {
  const g = genres().filter((x) => ids.includes(x.id)), file = autour(o), r = [], vus = []; let ok = 0; const total = file.length; if (!total || !g.length) return [];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = file.shift());) { try { for (const q of await lisTuile(...t)) { const k = genreDe(q.props, g); if (k) r.push({ ...q, genre: k.id }); } ok++; } catch (e) { console.info('lieux', e.message); } } }));
  if (!ok) throw Object.assign(new Error('reseau'), { code: 'reseau' });
  /* un même lieu peut être écrit dans deux tuiles voisines, ou deux arrêts se faire face */
  return r.filter((q) => { if (vus.some((v) => v.genre === q.genre && Math.abs(v.lat - q.lat) < .0006 && haversine([v.lon, v.lat], [q.lon, q.lat]) < (q.genre === 'transport' ? 60 : 12))) return false; vus.push(q); return true; });
}

/* ---- noms de lieux des cartes gardées ---- */
const RANG = { city: 6, capital: 6, state_capital: 6, town: 5, village: 4, suburb: 3, hamlet: 3, peak: 3, locality: 2 };
let index = null, signe = '';
async function lisNoms() {
  const l = tuilesGardees(10); const s = l.map((t) => t.join('/')).join(); if (index && signe === s) return index; const m = new Map(), f = [...l];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = f.shift());) { const b = await tuileGardee(...t); if (!b?.byteLength) continue; const n = 2 ** t[0]; for (const o of litTuile(b, ['place_labels', 'mountain_peaks'], true)) { if (!o.props.name || !o.lignes[0]) continue; const [a, c] = o.lignes[0][0], q = { nom: o.props.name, rang: RANG[o.kind] || 1, lon: LON(t[1] + a / o.taille, n), lat: LAT(t[2] + c / o.taille, n) }; m.set(`${q.nom} ${q.lon.toFixed(2)} ${q.lat.toFixed(2)}`, q); } } }));
  signe = s; return (index = [...m.values()].map((q) => ({ ...q, plat: plat(q.nom) })));
}
/** Noms écrits sur la carte autour d'un point, à une trentaine de kilomètres : { nom, lon, lat }. */
export async function nomsAutour(lon, lat) {
  const z = 10, n = 2 ** z, x = Math.floor(X(lon) / N * n), y = Math.floor(Y(lat) / N * n), r = []; await Promise.all([-1, 0, 1].flatMap((i) => [-1, 0, 1].map(async (j) => { const b = await tuile(z, x + i, y + j, AbortSignal.timeout(12000)).catch(() => null); if (b?.byteLength) for (const o of litTuile(b, ['place_labels', 'mountain_peaks'], true)) { const q = o.lignes[0]?.[0]; if (o.props.name && q) r.push({ nom: o.props.name, lon: LON(x + i + q[0] / o.taille, n), lat: LAT(y + j + q[1] / o.taille, n) }); } }))); return r;
}
/** Noms des cartes gardées qui ressemblent à un nom mal lu. */
export async function ressemblants(q, n = 12) { const c = plat(q); return (await lisNoms()).map((x) => ({ nom: x.nom, lon: x.lon, lat: x.lat, k: ressemble(c, x.plat) })).filter((x) => x.k > .7).sort((a, b) => b.k - a.k).slice(0, n); }
/** Cherche un village, un hameau ou un sommet dans les cartes gardées sur l'appareil. */
export async function chercheGardes(q, pres, n = 6) {
  const c = plat(q.trim()); if (!c) return []; const l = (await lisNoms()).filter((x) => x.plat.includes(c)).map((x) => ({ ...x, d: pres ? haversine([pres.lon, pres.lat], [x.lon, x.lat]) : 0, note: (x.plat === c ? 0 : x.plat.startsWith(c) ? 1 : 2) }));
  return l.sort((a, b) => a.note - b.note || (pres ? a.d - b.d : b.rang - a.rang)).slice(0, n).map(({ nom, lon, lat, d }) => ({ nom, lon, lat, d: pres ? d : null }));
}
