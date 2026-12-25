/** Lecture du plan par Gemini, avec la clé de l'utilisateur. Une seule demande par photo. */
import { CONFIG } from '../config.js';
import { reglages } from './base.js';
import { enToile, enBlob, toile, libere } from './images.js';
import { passages, calerParLieux } from './calc/calage.js';
import { orderCorners } from './calc/cornerdetect.js';
import { isConvexQuad } from './calc/homography.js';
import { situe } from './services.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const erreur = (code, m = code) => Object.assign(new Error(m), { code });
const en64 = (b) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = ko; r.readAsDataURL(b); });

/** Vérifie une clé sans consommer de demande. Renvoie les modèles Flash qu'elle peut utiliser. */
export async function verifieCle(cle) {
  let r; try { r = await fetch(API + '?pageSize=200', { headers: { 'x-goog-api-key': cle } }); } catch { throw erreur('reseau'); }
  if (r.status === 400 || r.status === 401 || r.status === 403) throw erreur('cle'); if (!r.ok) throw erreur(r.status === 429 ? 'quota' : 'ia');
  return ((await r.json()).models || []).filter((m) => /^models\/gemini-[\d.]+-flash(-lite)?$/.test(m.name) && m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.slice(7)).sort((a, b) => parseFloat(b.slice(7)) - parseFloat(a.slice(7)) || b.length - a.length);
}
async function demande(texte, blobs) {
  const images = await Promise.all(blobs.map(async (b) => ({ inline_data: { mime_type: 'image/jpeg', data: await en64(b) } }))), modele = reglages.modele || CONFIG.modele;
  const appel = (plus) => fetch(`${API}/${encodeURIComponent(modele)}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(120000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': reglages.cleIA }, body: JSON.stringify({ contents: [{ parts: [...images, { text: texte }] }], generationConfig: { responseMimeType: 'application/json', ...plus } }) });
  let r; try { r = await appel({ thinkingConfig: { thinkingLevel: 'low' }, mediaResolution: 'MEDIA_RESOLUTION_HIGH' }); if (r.status === 400 && /think|resolution/i.test(await r.clone().text())) r = await appel({}); } catch (e) { throw erreur(e.name === 'TimeoutError' ? 'lent' : 'reseau'); }
  for (let n = 0; n < 2 && [500, 502, 503, 504].includes(r.status); n++) { await new Promise((ok) => setTimeout(ok, 4000 * (n + 1))); try { r = await appel({}); } catch (e) { throw erreur(e.name === 'TimeoutError' ? 'lent' : 'reseau'); } } /* service surchargé : ça passe souvent au deuxième essai */
  if (r.status === 429) throw erreur(/PerMinute/i.test(await r.text().catch(() => '')) ? 'presse' : 'quota'); if ([400, 401, 403].includes(r.status)) throw erreur('cle'); if (!r.ok) throw erreur('ia');
  const j = await r.json(), t = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  try { return JSON.parse(t); } catch { throw erreur('lecture'); }
}

/* Gemini donne ses coordonnées en [y, x], de 0 à 1000. */
const point = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && v >= -50 && v <= 1050) ? [Math.min(1, Math.max(0, p[1] / 1000)), Math.min(1, Math.max(0, p[0] / 1000))] : null;
const ligne = (l) => (Array.isArray(l) ? l : []).map(point).filter(Boolean);
const lignes = (l) => (Array.isArray(l) ? (l.length && point(l[0]) ? [ligne(l)] : l.map(ligne)) : []).filter((x) => x.length > 1);
const TRAIT = 'The route is a walking or cycling course overprinted on the map: usually one winding line in a distinctive colour, following small roads and paths. It is not a motorway, main road, railway, river, stream or boundary.';

/** Nettoie la réponse : tout ce qui est absurde est ignoré plutôt que gardé. */
export function comprend(v, photo) {
  let coins = ligne(v?.corners).map(([x, y]) => [x * photo.l, y * photo.h]); coins = coins.length === 4 ? orderCorners(coins).map(([x, y]) => ({ x, y })) : null; if (coins && !isConvexQuad(coins)) coins = null;
  const region = v?.region && Number.isFinite(v.region.lat) && Number.isFinite(v.region.lon) && Math.abs(v.region.lat) <= 85 && Math.abs(v.region.lon) <= 180 ? { lat: v.region.lat, lon: v.region.lon, nom: String(v.region.name || '') } : null;
  const lieux = (Array.isArray(v?.places) ? v.places : []).map((o) => ({ nom: String(o?.name || '').trim(), p: point(o?.point) })).filter((o) => o.nom.length > 1 && o.p).slice(0, 14);
  return { coins, quarts: [0, 90, 180, 270].includes(v?.turn) ? v.turn / 90 : null, trait: lignes(v?.route), lieux, region };
}

export async function litPlan(photo, blob) {
  const c = await enToile(blob), b = await enBlob(c, 'image/jpeg', .86); libere(c);
  return comprend(await demande(`This photo shows a printed map sheet, possibly rotated. ${TRAIT} Read everything in one pass and return JSON:
{"corners":[[y,x] x4],"turn":0|90|180|270,"route":[[[y,x],...],...],"places":[{"name":"...","point":[y,x]}],"region":{"name":"...","lat":0.0,"lon":0.0}}
All [y,x] refer to the photo as given, normalised 0-1000.
corners: the 4 corners of the printed map area (without its white paper margin), clockwise from the top left of the photo; if one is cut off, the point where the map leaves the photo.
turn: degrees to rotate the photo clockwise so that the map text reads upright.
route: the route as one list per continuous line, points in order from start to finish, 150 to 250 points in total, closer together in bends. Empty list if there is no such route.
places: up to 14 printed names of towns, villages and hamlets, spread over the whole map, exact spelling, point = centre of the settlement itself, not of its label.
region: the part of the world shown, approximate centre in degrees, or null if unknown.`, [b]), photo);
}

/** Deuxième demande, seulement si on la veut : le trait relu sur 6 agrandissements envoyés ensemble. */
export async function relitTrait(p, blobPlan) {
  const c = await enToile(blobPlan), W = c.width, H = c.height, large = W >= H, nx = large ? 3 : 2, ny = large ? 2 : 3, w = Math.round(W / nx * 1.1), h = Math.round(H / ny * 1.1), o = [], b = [];
  for (let k = 0; k < 6; k++) { const x = Math.round((W - w) * (k % nx) / (nx - 1)), y = Math.round((H - h) * Math.floor(k / nx) / (ny - 1)), m = toile(w, h); m.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h); o.push([x, y]); b.push(await enBlob(m, 'image/jpeg', .88)); libere(m); }
  libere(c); const v = await demande(`${TRAIT} The 6 images are enlarged pieces of the same map, numbered 1 to 6 in the order given, ${nx} across and ${ny} down, overlapping slightly. In each piece the route may enter and leave several times, or be absent. Return JSON {"pieces":[{"piece":1,"segments":[[[y,x],...],...]},...]}: one list of ordered, closely spaced points per continuous stretch, normalised 0-1000 inside that piece, and an empty list if there is no route.`, b);
  const t = passages(p), r = []; for (const m of Array.isArray(v?.pieces) ? v.pieces : []) { const q = o[m?.piece - 1]; if (q) for (const l of lignes(m.segments)) r.push(l.map(([x, y]) => t.versPhoto([q[0] + x * w, q[1] + y * h]))); }
  return r;
}

/** Cale le plan avec les noms lus, près de la photo, du téléphone ou de la région reconnue. */
export async function caleAvecLieux(p, lu, pres) {
  if (lu.lieux.length < 3) return []; const c = await situe(lu.lieux.map((l) => l.nom), pres || lu.region);
  return calerParLieux(lu.lieux.map((l, i) => ({ ...l, candidats: c[i] })), p);
}
