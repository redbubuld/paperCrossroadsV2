/** Correction de la photo par Gemini, avec la clé de l'utilisateur. Une seule demande par photo. */
import { CONFIG } from '../config.js';
import { reglages } from './base.js';
import { enToile, enBlob, libere } from './images.js';
import { orderCorners } from './calc/cornerdetect.js';
import { isConvexQuad } from './calc/homography.js';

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
const points = (l) => (Array.isArray(l) ? l : []).map(point).filter(Boolean);

/** Nettoie la réponse : tout ce qui est absurde est ignoré plutôt que gardé. */
export function comprend(v, photo) {
  let coins = points(v?.corners).map(([x, y]) => [x * photo.l, y * photo.h]); coins = coins.length === 4 ? orderCorners(coins).map(([x, y]) => ({ x, y })) : null; if (coins && !isConvexQuad(coins)) coins = null;
  return { coins, blancs: points(v?.white).slice(0, 24) };
}

/** Coins, cadrage, perspective et couleurs, en une seule demande. L'IA montre où regarder ; c'est l'app qui corrige les pixels, donc rien n'est inventé sur le plan. */
export async function litPlan(photo, blob) {
  const c = await enToile(blob), b = await enBlob(c, 'image/jpeg', .86); libere(c);
  return comprend(await demande(`This photo shows a printed map sheet, possibly rotated, seen at an angle, and badly lit. The app will crop it, remove the perspective and correct its colours from your answer. Return JSON:
{"corners":[[y,x] x4],"white":[[y,x],...]}
All [y,x] refer to the photo as given, normalised 0-1000.
corners: the 4 corners of the printed map area itself, without its white paper margin, title block or background, clockwise from the top left of the photo. Follow the printed edges precisely. If a corner is hidden (tape, finger, fold), give the point where the two edges would meet; if it is cut off, the point where the map leaves the photo.
white: 8 to 20 points lying on blank unprinted white paper, used as colour reference: in the paper margin around the map and, if there are any, in blank areas inside it. Spread them as widely as possible over the sheet, in bright and shaded parts alike. Never on a reflection or glare, on coloured print, on plastic, tape, or on the background.`, [b]), photo);
}
