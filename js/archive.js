/** Fichiers à garder ou à envoyer : GPX, archive d'un plan, sauvegarde complète, KMZ. */
import { zipSync, unzipSync, strToU8, strFromU8 } from '../lib/fflate.js';
import * as P from './plans.js';
import { summarize } from './calc/gpx.js';
import { caler } from './calc/calage.js';
import { imageCornersLonLat } from './calc/georef.js';
import { lonLatToMerc, mercToLonLat } from './calc/georef.js';
import { enToile, enBlob, toile, libere } from './images.js';

const x = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const nomFichier = (n) => (n.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'plan');
export function ecritGpx(g, nom) {
  const c = (v) => v.toFixed(6);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="PaperCrossRoads" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${x(nom)}</name></metadata>\n${g.waypoints.map((w) => `<wpt lat="${c(w.lat)}" lon="${c(w.lon)}">${w.name ? `<name>${x(w.name)}</name>` : ''}${w.type ? `<type>${x(w.type)}</type>` : ''}</wpt>\n`).join('')}${g.segments.length ? `<trk><name>${x(nom)}</name>\n${g.segments.map((s) => `<trkseg>\n${s.map((p) => `<trkpt lat="${c(p[1])}" lon="${c(p[0])}">${p[2] != null ? `<ele>${(+p[2]).toFixed(1)}</ele>` : ''}</trkpt>`).join('\n')}\n</trkseg>`).join('\n')}\n</trk>\n` : ''}</gpx>\n`;
}
export const blobGpx = (p) => new Blob([ecritGpx(p.gpx, p.nom)], { type: 'application/gpx+xml' });

const octets = async (b) => new Uint8Array(await b.arrayBuffer());
async function contenu(p, dossier = '') {
  const { edit, ...meta } = p, o = { [dossier + 'plan.json']: strToU8(JSON.stringify({ app: 'PaperCrossRoads', format: 2, plan: { ...meta, edit } })) };
  for (const [n, f] of [['photo', 'photo.jpg'], ['plan', 'plan.jpg'], ['mini', 'mini.jpg']]) { const b = await P.fichier(p.id, n); if (b) o[dossier + f] = [await octets(b), { level: 0 }]; }
  if (p.gpx) o[dossier + 'trace.gpx'] = strToU8(ecritGpx(p.gpx, p.nom)); return o;
}
const zip = (o) => new Blob([zipSync(o, { level: 6 })], { type: 'application/zip' });
export const archivePlan = async (p) => zip(await contenu(p));
export async function archiveTout() { const o = {}; for (const p of P.plans()) Object.assign(o, await contenu(p, p.id + '/')); return zip(o); }

/* Un fichier reçu peut venir de n'importe qui : on ne garde que les champs connus, bien formés. */
const nb = (v, a = -Infinity, b = Infinity) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const ll = (p) => Array.isArray(p) && nb(p[0], -180, 180) && nb(p[1], -90, 90);
const texte = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
const seg = (l) => (Array.isArray(l) ? l.filter(ll).map((p) => [p[0], p[1], nb(p[2]) ? p[2] : null]) : []);
const pois = (l) => (Array.isArray(l) ? l.filter((w) => w && ll([w.lon, w.lat])).slice(0, 5000).map((w) => ({ lon: w.lon, lat: w.lat, name: texte(w.name), type: texte(w.type, 40) })) : []);
export function propre(v) {
  if (!v || typeof v !== 'object') return null; const t = (o) => (o && nb(o.l, 1, 20000) && nb(o.h, 1, 20000) ? { l: o.l, h: o.h } : null), photo = t(v.photo);
  const p = { id: /^[0-9a-f-]{36}$/.test(v.id) ? v.id : crypto.randomUUID(), nom: texte(v.nom, 120).trim() || 'Plan', couleur: P.COULEURS.includes(v.couleur) ? v.couleur : P.COULEURS[0], cree: nb(v.cree) ? v.cree : Date.now(), modif: nb(v.modif) ? Math.min(v.modif, Date.now()) : Date.now(), photo, taille: photo && t(v.taille), quarts: [0, 1, 2, 3].includes(v.quarts) ? v.quarts : 0, horsLigne: v.horsLigne !== false, fini: !!v.fini, ...(v.gpxIA ? { gpxIA: true } : {}), ...(v.gpxRetire ? { gpxRetire: true } : {}), couleurs: !!v.couleurs, coinsTrouves: !!v.coinsTrouves, coinsMain: !!v.coinsMain, lieu: v.lieu && ll([v.lieu.lon, v.lieu.lat]) ? { lon: v.lieu.lon, lat: v.lieu.lat } : null, zone: v.zone && ll([v.zone.lon, v.zone.lat]) ? { lon: v.zone.lon, lat: v.zone.lat, nom: texte(v.zone.nom, 120), ...(v.zone.auto ? { auto: true } : {}) } : null, supprime: nb(v.supprime) ? v.supprime : null, coins: null, gpx: null, edit: null };
  if (photo && Array.isArray(v.coins) && v.coins.length === 4 && v.coins.every((c) => nb(c?.x) && nb(c?.y))) p.coins = v.coins.map((c) => ({ x: c.x, y: c.y })); if (photo && !p.coins) p.coins = [{ x: 0, y: 0 }, { x: photo.l, y: 0 }, { x: photo.l, y: photo.h }, { x: 0, y: photo.h }];
  p.points = (Array.isArray(v.points) ? v.points : []).filter((q) => Array.isArray(q?.p) && nb(q.p[0], -1, 2) && nb(q.p[1], -1, 2) && ll([q.gps?.lon, q.gps?.lat])).slice(0, 60).map((q) => ({ p: [q.p[0], q.p[1]], gps: { lon: q.gps.lon, lat: q.gps.lat } }));
  if (Array.isArray(v.blancs)) p.blancs = v.blancs.filter((a) => Array.isArray(a) && nb(a[0], 0, 1) && nb(a[1], 0, 1)).slice(0, 24).map((a) => [a[0], a[1]]);
  if (photo && Array.isArray(v.courbe) && v.courbe.length === 4 && v.courbe.every((c) => Array.isArray(c) && nb(c[0], -.15, .15) && nb(c[1], -.15, .15))) p.courbe = v.courbe.map((c) => [c[0], c[1]]);
  if (Array.isArray(v.trait)) p.trait = v.trait.map((l) => (Array.isArray(l) ? l.filter((a) => Array.isArray(a) && nb(a[0], -1, 2) && nb(a[1], -1, 2)).map((a) => [a[0], a[1]]) : [])).filter((l) => l.length > 1);
  if (v.gpx) { const s = (Array.isArray(v.gpx.segments) ? v.gpx.segments : []).map(seg).filter((l) => l.length > 1), w = pois(v.gpx.waypoints); if (s.length || w.length) p.gpx = summarize({ name: p.nom, segments: s, waypoints: w }); }
  const e = v.edit; if (p.gpx && e && Array.isArray(e.points) && Array.isArray(e.troncons) && e.points.every(ll) && e.troncons.length === Math.max(0, e.points.length - 1)) { const tr = e.troncons.map((q) => ({ mode: ['chemin', 'droit', 'garde'].includes(q?.mode) ? q.mode : 'garde', pts: seg(q?.pts) })); if (tr.every((q) => q.pts.length > 1)) p.edit = { points: e.points.map((q) => [q[0], q[1]]), troncons: tr, pois: pois(e.pois) }; }
  return p;
}
const MAX = 400e6;
/** Lit une archive : renvoie [{ plan, fichiers }]. */
export async function lisArchive(blob) {
  let total = 0; const z = unzipSync(await octets(blob), { filter: (f) => { total += f.originalSize; if (total > MAX) throw new Error('gros'); return /(^|\/)(plan\.json|(photo|plan|mini)\.jpg)$/.test(f.name); } }), r = [];
  for (const n of Object.keys(z).filter((k) => /(^|\/)plan\.json$/.test(k))) {
    const d = n.slice(0, -9); let j; try { j = JSON.parse(strFromU8(z[n])); } catch { continue; } if (j?.app !== 'PaperCrossRoads') continue; const p = propre(j.plan); if (!p) continue;
    const f = {}; for (const k of ['photo', 'plan', 'mini']) if (z[`${d}${k}.jpg`]) f[k] = new Blob([z[`${d}${k}.jpg`]], { type: 'image/jpeg' });
    if (p.photo && !f.photo) { p.photo = p.taille = p.coins = null; p.points = []; } if (p.taille && !f.plan) p.taille = null; if (p.photo || p.gpx) r.push({ plan: p, fichiers: f });
  } return r;
}
export async function range({ plan: p, fichiers }, o = {}) { for (const [k, b] of Object.entries(fichiers)) await P.gardeFichier(p.id, k, b); await P.garde(p, o); return p; }
/** Plan reçu : toujours ajouté, jamais écrasé. */
export function recoit(r) { const p = r.plan; if (P.existe(p.id)) p.id = crypto.randomUUID(); p.supprime = null; p.nom = P.nomUnique(p.nom, p.id); return range(r); }
/** Sauvegarde reprise : le plus récent gagne, rien n'est doublé. */
export async function reprend(l) { let n = 0; for (const r of l) { const d = P.existe(r.plan.id); if (d && !d.supprime && d.modif >= r.plan.modif) continue; r.plan.supprime = null; r.plan.nom = P.nomUnique(r.plan.nom, r.plan.id); await range(r); n++; } return n; }

/** Plan posé sur la carte, nord en haut, en dalles de 1024 px (limite des GPS Garmin). */
export async function kmz(p) {
  const f = caler(p), c = imageCornersLonLat(f.matrix, p.taille.l, p.taille.h).map(([lon, lat]) => lonLatToMerc(lon, lat)), xs = c.map((q) => q.x), ys = c.map((q) => q.y), X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
  const k = Math.min(3072 / Math.max(X1 - X0, Y1 - Y0), p.taille.l / Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y)), W = Math.max(1, Math.round((X1 - X0) * k)), H = Math.max(1, Math.round((Y1 - Y0) * k)), src = await enToile(await P.fichier(p.id, 'plan')), o = {}, s = [];
  const px = c.map((q) => [(q.x - X0) * k, (Y1 - q.y) * k]), a = (px[1][0] - px[0][0]) / src.width, b = (px[1][1] - px[0][1]) / src.width, d = (px[3][0] - px[0][0]) / src.height, e = (px[3][1] - px[0][1]) / src.height;
  for (let y = 0; y < H; y += 1024) for (let q = 0; q < W; q += 1024) {
    const w = Math.min(1024, W - q), h = Math.min(1024, H - y), t = toile(w, h), g = t.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.setTransform(a, b, d, e, px[0][0] - q, px[0][1] - y); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0);
    const n = `files/${s.length}.jpg`, no = mercToLonLat(X0 + q / k, Y1 - y / k), se = mercToLonLat(X0 + (q + w) / k, Y1 - (y + h) / k); o[n] = [await octets(await enBlob(t, 'image/jpeg', .85)), { level: 0 }]; libere(t);
    s.push(`<GroundOverlay><name>${s.length + 1}</name><drawOrder>50</drawOrder><Icon><href>${n}</href></Icon><LatLonBox><north>${no.lat}</north><south>${se.lat}</south><east>${se.lon}</east><west>${no.lon}</west></LatLonBox></GroundOverlay>`);
  }
  libere(src); const l = p.gpx ? p.gpx.segments.map((q) => `<Placemark><name>${x(p.nom)}</name><Style><LineStyle><color>ff0a71e8</color><width>4</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${q.map((r) => r[0].toFixed(6) + ',' + r[1].toFixed(6)).join(' ')}</coordinates></LineString></Placemark>`).join('') + p.gpx.waypoints.map((w) => `<Placemark><name>${x(w.name)}</name><Point><coordinates>${w.lon.toFixed(6)},${w.lat.toFixed(6)}</coordinates></Point></Placemark>`).join('') : '';
  o['doc.kml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(p.nom)}</name>${s.join('')}${l}</Document></kml>`);
  return new Blob([zipSync(o)], { type: 'application/vnd.google-earth.kmz' });
}
