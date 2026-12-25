/** Place un plan sans rien demander : lit ses noms, devine la région, puis compare à la carte. Tout se passe sur l'appareil, sauf la recherche des noms. */
import { morceaux, tranche } from './calc/lecture.js';
import { nomsUtiles, regions, confirme, pose, plat, ressemble } from './calc/noms.js';
import { lieuxDesNoms } from './services.js';
import { nomsAutour, ressemblants } from './lieux.js';
import { aPlat, toile, libere } from './images.js';
import { ios, android } from './ui.js';

/* Un téléphone a peu de mémoire : au-delà, iOS recharge la page sans prévenir. Un seul lecteur, de petits morceaux, et la photo gardée. */
const LEGER = ios || android || (navigator.deviceMemory || 8) < 4, COTE = LEGER ? 640 : 960;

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
  const o = await charge(avance, signal), nb = LEGER ? 1 : Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)), W = Array.from({ length: nb }, () => new Worker(new URL('./lecture.worker.js', import.meta.url), { type: 'module' }));
  const ferme = () => W.forEach((w) => w.terminate()); signal?.addEventListener('abort', ferme);
  try { await stop(Promise.all(W.map((w) => demande(w, { ouvre: o }, nb === 1 ? Object.values(o) : []))), signal); } catch (e) { ferme(); throw e; }
  return { ferme,
    /** Quarts de tour à ajouter pour remettre les textes droits (0 à 3), ou null. */
    async sens(c) {
      const X = c.width / 2, Y = c.height / 2, l = morceaux(c.width, c.height, COTE, 0).sort((a, b) => Math.hypot(a[0] + a[2] / 2 - X, a[1] + a[3] / 2 - Y) - Math.hypot(b[0] + b[2] / 2 - X, b[1] + b[3] / 2 - Y)).slice(0, LEGER ? 12 : 9), v = [0, 0, 0, 0];
      /* chaque morceau vote : un seul contient parfois trop peu de textes, ou surtout des rues de travers */
      while (l.length) { await stop(Promise.all(W.map(async (w) => { const m = l.shift(); if (!m) return; const im = extrait(c, m, 1); (await demande(w, { image: im, sens: true }, [im.data])).forEach((q, k) => { v[k] += q; }); })), signal); const s = tranche(v, { mini: 5, part: .7 }); if (s !== null) return s; }
      console.info('sens du plan', v.map((q) => q.toFixed(1)).join(' ')); return tranche(v, { mini: 1.5, part: .5 });
    },
    /** Textes de la toile : { texte, note, x, y, h } en pixels de la toile. `zoom` grossit les petites lettres. */
    async lit(c, { zoom = 1, avance: a = () => {} } = {}) {
      const file = morceaux(c.width, c.height, Math.round(COTE / zoom), Math.round(130 / zoom)), n = file.length, r = []; let fait = 0;
      await stop(Promise.all(W.map(async (w) => { for (let m; (m = file.shift());) { const im = extrait(c, m, zoom); for (const q of await demande(w, { image: im }, [im.data])) r.push({ texte: q.texte, note: q.note, x: m[0] + q.x * m[2] / im.width, y: m[1] + q.y * m[3] / im.height, h: q.h * m[3] / im.height }); a(++fait / n); } })), signal); return r;
    } };
}
const stop = (f, s) => (s ? Promise.race([f, new Promise((_, ko) => { if (s.aborted) ko(s.reason); s.addEventListener('abort', () => ko(s.reason), { once: true }); })]) : f);
const planPourLire = (p, photo) => aPlat(p, photo, { cote: LEGER ? 3000 : 4000 });

/* ---- du plan à la carte ---- */

/* La photo d'origine est plus fine que celle gardée : les petits noms s'y lisent mieux. Elle ne sert que tant que l'app reste ouverte. */
const origines = new Map();
export const retiens = (id, f) => { origines.clear(); if (f && !LEGER) origines.set(id, f); };

/* Textes déjà lus, tant que le cadrage ne change pas : chercher ailleurs ne demande pas de tout relire. */
let lus = null; const cadre = (p) => JSON.stringify([p.id, p.photo, p.quarts, p.coins.map((c) => [Math.round(c.x), Math.round(c.y)])]);
export const dejaLu = (p) => lus?.cle === cadre(p);

/**
 * @param essaie(lieu, options) place le plan près de ce lieu, ou lève une erreur de code 'affinage'
 * @param tourne(quarts) remet le plan droit
 * @param dis(etape, part) avancement : 'outil', 'lecture', 'region', 'carte'
 * @param dabord lieux à essayer dès que le plan est droit, avant de lire les noms
 * @param essaye ces lieux l'ont déjà été, avec le plan tel quel : inutile de recommencer s'il n'était pas de travers
 * @param proches lieux probables, du plus sûr au moins sûr : les noms lus y sont comparés à la carte, sans rien demander à un service
 * @param zone lieu indiqué par l'utilisateur : départage les villages du même nom
 * Renvoie { noms, place } : les noms lus, et le lieu trouvé (ou null).
 */
export async function placeParNoms(p, photo, { essaie, tourne, dis = () => {}, dabord = [], essaye = false, proches = [], zone = null, enLigne = true, signal } = {}) {
  const deja = dejaLu(p) ? lus : null, ouvre = () => ouvreLecteur({ avance: (v) => dis('outil', v), signal }), faits = []; let o = null, c = null, noms = [], textes = deja?.textes || [], taille = deja?.taille;
  const cle = (q) => `${q.lon.toFixed(2)}/${q.lat.toFixed(2)}/${!!q.o?.portee}`, tente = async (file) => { file = file.filter((q) => !faits.includes(cle(q))); for (const [i, q] of file.entries()) { faits.push(cle(q)); try { await essaie(q, { ...q.o, avance: (v) => dis('carte', (i + v) / file.length) }); return q; } catch (e) { if (e.code !== 'affinage') throw e; } signal?.throwIfAborted(); } return null; };
  const cartes = new Map(), carte = (q) => { const k = `${q.lon.toFixed(1)}/${q.lat.toFixed(1)}`; if (!cartes.has(k)) cartes.set(k, nomsAutour(q.lon, q.lat)); return cartes.get(k); };
  const juge = async (l) => (await Promise.all(l.map(async (q) => confirme(q, noms, await carte(q))))).map((q) => ({ ...q, pose: pose(q.reconnus, taille) })).sort((a, b) => b.note + (b.pose?.ok || 0) - a.note - (a.pose?.ok || 0)), dit = (quoi, r) => console.info(quoi, noms.map((n) => n.q), r.map((q) => [q.noms.map((n) => n.nom), q.reconnus.map((n) => n.nom), q.note]));
  const aEssayer = (r) => r.flatMap((q) => [...(q.pose ? [{ lon: q.pose.lon, lat: q.pose.lat, o: { largeurs: [q.pose.largeur * .65, q.pose.largeur * 1.5], portee: .3, essais: 4 } }] : []), { lon: q.lon, lat: q.lat, o: {} }]);
  const faitPlace = () => { if (LEGER && o) { o.ferme(); o = null; libere(c); } }; /* téléphone : place nette avant chaque comparaison à la carte */
  try {
    const lis = async () => { const f = origines.get(p.id); libere(c); c = f ? await planPourLire(p, f).catch(() => null) : null; c ??= await planPourLire(p, photo); };
    if (!deja) {
      dis('outil', 0); o = await ouvre(); dis('lecture', 0); await lis(); const s = await o.sens(c); if (s) { await tourne(s); await lis(); } taille = { l: c.width, h: c.height };
      if (dabord.length && (s || !essaye)) { faitPlace(); const q = await tente(dabord.map((l) => ({ lon: l.lon, lat: l.lat }))); if (q) return { noms, place: q }; }
    }
    for (const zoom of deja ? [0] : [1, 1.6]) {
      if (zoom) { if (!o) { dis('lecture', 0); o = await ouvre(); await lis(); } textes = textes.concat(await o.lit(c, { zoom, avance: (v) => dis('lecture', v) })); faitPlace(); }
      const vus = noms.map((n) => n.q).join(); noms = nomsUtiles(textes, 12); if (!noms.length || noms.map((n) => n.q).join() === vus) continue; dis('region', 0);
      /* d'abord près des lieux probables : deux noms retrouvés suffisent à tenter, et la comparaison tranche */
      for (const l of proches) { const r = (await juge(regions(noms, await voisins(noms, await carte(l)), { max: 2 }))).filter((q) => q.reconnus.length > 1); signal?.throwIfAborted(); if (!r.length) continue; dit('noms reconnus près de', r); const q = await tente(aEssayer(r)); if (q) return { noms, place: q }; }
      if (!enLigne && deja) break;
      const l = enLigne ? await lieuxDesNoms(noms.map((n) => n.q), { zone, avance: (v) => dis('region', v) }) : await Promise.all(noms.map((n) => ressemblants(n.q))); signal?.throwIfAborted();
      const r = await juge(regions(noms, l, { pres: zone || proches[0], poids: zone ? 1 : .25, max: 6 })); dit('noms lus', r); const q = await tente(aEssayer(r.slice(0, 4))); if (q) return { noms, place: q };
    }
    return { noms, place: null };
  } finally { if (textes.length && taille) lus = { cle: cadre(p), textes, taille }; o?.ferme(); libere(c); }
}
/* pour chaque nom lu, ceux de la carte qui lui ressemblent */
const voisins = (noms, carte) => { const l = carte.map((q) => ({ ...q, plat: plat(q.nom) })); return noms.map((n) => l.filter((q) => ressemble(n.plat, q.plat) > .74)); };
