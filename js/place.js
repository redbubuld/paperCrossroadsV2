/** Place un plan sans rien demander : lit ses noms, devine la région, puis compare à la carte. Tout se passe sur l'appareil, sauf la recherche des noms. */
import { morceaux } from './calc/lecture.js';
import { nomsUtiles, regions, confirme, pose } from './calc/noms.js';
import { lieuxDesNoms } from './services.js';
import { nomsAutour, ressemblants } from './lieux.js';
import { aPlat, toile, libere } from './images.js';

/* ---- le lecteur de noms : environ 10 Mo, téléchargés une seule fois, au premier besoin ---- */
const CACHE = 'lecteur-1', PIECES = [['wasm', 14.8], ['det', 2.7], ['rec', 3.3]], URLS = { wasm: 'ort.wasm', det: 'det.onnx', rec: 'rec.onnx' }, u = (k) => new URL('../lib/ocr/' + URLS[k], import.meta.url).href;
export const MO = 10;
/** Vrai si l'outil est déjà sur l'appareil. */
export const pret = async () => { try { const c = await caches.open(CACHE); return (await Promise.all(PIECES.map(([k]) => c.match(u(k))))).every(Boolean); } catch { return false; } };
async function charge(avance, signal) {
  const c = await caches.open(CACHE).catch(() => null), o = {}, lu = {}, total = PIECES.reduce((s, [, m]) => s + m, 0);
  await Promise.all(PIECES.map(async ([k, mo]) => {
    const g = await c?.match(u(k)); if (g) { o[k] = await g.arrayBuffer(); lu[k] = mo; return; }
    let r; try { r = await fetch(u(k), { signal }); if (!r.ok) throw 0; const l = r.body.getReader(), b = []; let n = 0; for (let q; !(q = await l.read()).done;) { b.push(q.value); n += q.value.length; lu[k] = Math.min(mo, n / 1e6); avance(Object.values(lu).reduce((s, v) => s + v, 0) / total); } o[k] = await new Blob(b).arrayBuffer(); }
    catch (e) { throw signal?.aborted ? signal.reason : Object.assign(new Error('lecteur'), { code: 'reseau' }); }
    await c?.put(u(k), new Response(o[k])).catch(() => {}); /* plus de place : on relira en ligne */
  })); return o;
}
const demande = (w, m, dons = []) => new Promise((ok, ko) => { w.onmessage = ({ data }) => (data.e ? ko(new Error(data.e)) : ok(data.r)); w.onerror = () => ko(new Error('lecteur')); w.postMessage(m, dons); });
const extrait = (c, [x, y, l, h], k) => { const W = Math.max(32, Math.round(l * k / 32) * 32), H = Math.max(32, Math.round(h * k / 32) * 32), t = toile(W, H), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, l, h, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data.buffer; libere(t); return { data: d, width: W, height: H }; };

/** Ouvre le lecteur. À fermer après usage : il occupe beaucoup de mémoire. */
async function ouvreLecteur({ avance = () => {}, signal } = {}) {
  const o = await charge(avance, signal), petit = (navigator.deviceMemory || 4) < 4, nb = petit ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)), W = Array.from({ length: nb }, () => new Worker(new URL('./lecture.worker.js', import.meta.url), { type: 'module' }));
  const ferme = () => W.forEach((w) => w.terminate()); signal?.addEventListener('abort', ferme);
  try { await stop(Promise.all(W.map((w) => demande(w, { ouvre: o }))), signal); } catch (e) { ferme(); throw e; }
  return { ferme,
    /** Quarts de tour à ajouter pour remettre les textes droits (0 à 3), ou null. */
    sens: (c) => { const k = Math.min(1, 1600 / Math.max(c.width, c.height)); return stop(demande(W[0], { image: extrait(c, [0, 0, c.width, c.height], k), sens: true }), signal); },
    /** Textes de la toile : { texte, note, x, y, h } en pixels de la toile. `zoom` grossit les petites lettres. */
    async lit(c, { zoom = 1, avance: a = () => {} } = {}) {
      const file = morceaux(c.width, c.height, Math.round(960 / zoom), Math.round(130 / zoom)), n = file.length, r = []; let fait = 0;
      await stop(Promise.all(W.map(async (w) => { for (let m; (m = file.shift());) { const im = extrait(c, m, zoom); for (const q of await demande(w, { image: im }, [im.data])) r.push({ texte: q.texte, note: q.note, x: m[0] + q.x * m[2] / im.width, y: m[1] + q.y * m[3] / im.height, h: q.h * m[3] / im.height }); a(++fait / n); } })), signal); return r;
    } };
}
const stop = (f, s) => (s ? Promise.race([f, new Promise((_, ko) => { if (s.aborted) ko(s.reason); s.addEventListener('abort', () => ko(s.reason), { once: true }); })]) : f);
const planPourLire = (p, photo) => aPlat(p, photo, { cote: 4000 });

/* ---- du plan à la carte ---- */

/* La photo d'origine est plus fine que celle gardée : les petits noms s'y lisent mieux. Elle ne sert que tant que l'app reste ouverte. */
const origines = new Map();
export const retiens = (id, f) => { origines.clear(); if (f) origines.set(id, f); };

/**
 * @param essaie(lieu, options) place le plan près de ce lieu, ou lève une erreur de code 'affinage'
 * @param tourne(quarts) remet le plan droit
 * @param dis(etape, part) avancement : 'outil', 'lecture', 'region', 'carte'
 * Renvoie { noms, place } : les noms lus, et le lieu trouvé (ou null).
 */
export async function placeParNoms(p, photo, { essaie, tourne, dis = () => {}, pres = null, enLigne = true, signal } = {}) {
  dis('outil', 0); const o = await ouvreLecteur({ avance: (v) => dis('outil', v), signal }), faits = []; let c = null, noms = [], textes = [];
  try {
    const lis = async () => { const f = origines.get(p.id); libere(c); c = f ? await planPourLire(p, f).catch(() => null) : null; c ??= await planPourLire(p, photo); };
    dis('lecture', 0); await lis(); const s = await o.sens(c); if (s) { await tourne(s); await lis(); }
    for (const zoom of [1, 1.6]) {
      textes = textes.concat(await o.lit(c, { zoom, avance: (v) => dis('lecture', v) })); const vus = noms.map((n) => n.q).join(); noms = nomsUtiles(textes, 12); if (!noms.length || noms.map((n) => n.q).join() === vus) continue;
      dis('region', 0); const l = enLigne ? await lieuxDesNoms(noms.map((n) => n.q), (v) => dis('region', v)) : await Promise.all(noms.map((n) => ressemblants(n.q))); signal?.throwIfAborted();
      const taille = { l: c.width, h: c.height }, r = (await Promise.all(regions(noms, l, { pres, max: 6 }).map(async (q) => confirme(q, noms, await nomsAutour(q.lon, q.lat))))).map((q) => ({ ...q, pose: pose(q.reconnus, taille) })).sort((a, b) => b.note + (b.pose?.ok || 0) - a.note - (a.pose?.ok || 0)); console.info('noms lus', noms.map((n) => n.q), r.map((q) => [q.noms.map((n) => n.nom), q.reconnus.map((n) => n.nom), q.note]));
      const file = r.slice(0, 4).flatMap((q) => [...(q.pose ? [{ lon: q.pose.lon, lat: q.pose.lat, o: { largeurs: [q.pose.largeur * .65, q.pose.largeur * 1.5], portee: .3, essais: 4 } }] : []), { lon: q.lon, lat: q.lat, o: {} }]).filter((q) => !faits.some((f) => f === `${q.lon.toFixed(2)}/${q.lat.toFixed(2)}/${!!q.o.portee}`));
      for (const [i, q] of file.entries()) { faits.push(`${q.lon.toFixed(2)}/${q.lat.toFixed(2)}/${!!q.o.portee}`); try { await essaie(q, { ...q.o, avance: (v) => dis('carte', (i + v) / file.length) }); return { noms, place: q }; } catch (e) { if (e.code !== 'affinage') throw e; } signal?.throwIfAborted(); }
    }
    return { noms, place: null };
  } finally { o.ferme(); libere(c); }
}
