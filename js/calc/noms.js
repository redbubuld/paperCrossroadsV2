/** Des textes lus sur un plan à l'endroit où il se trouve : quels noms chercher, et quelle région les réunit. */
import { haversine } from './gpx.js';
export const plat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[-’'`´.]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b(st|sankt|sint)\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\b(mt|mount)\b/g, 'mont');
/** Ressemblance de deux noms, de 0 à 1 (lettres à changer). */
export function ressemble(a, b) {
  if (a === b) return 1; const n = a.length, m = b.length; if (!n || !m || Math.abs(n - m) > Math.max(n, m) * .4) return 0; let l = Array.from({ length: m + 1 }, (_, i) => i);
  for (let i = 1; i <= n; i++) { const c = [i]; for (let j = 1; j <= m; j++) c[j] = Math.min(l[j] + 1, c[j - 1] + 1, l[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); l = c; } return 1 - l[m] / Math.max(n, m);
}
/* mots qui ne situent rien : genres de lieux, légendes, voirie */
const VIDES = new Set(('bois foret forest domaniale communale ferme chateau etang lac mont moulin chapelle eglise abbaye rue route avenue chemin sentier place parking gare depart arrivee ravito ravitaillement zone quietude start finish end legende legend echelle scale nord north sud est ouest carte map plan karte wald berg see bach strasse weg hof muhle kapelle kirche schloss bahnhof straat laan bos kasteel molen kerk vijver meer station road street lane wood hill farm lake river church park hotel camping refuge col pic plage point www com http openstreetmap contributors contributeurs plotaroute komoot strava visorando ign rando circuit parcours boucle balade promenade reserve naturelle grand grande petit petite haut haute bas basse saint sainte sankt the les des aux sur sous von der die das van het hospital hopital ecole school cemetery cimetiere friedhof reservoir creek stream boundary spillway community gravel pit quarry mine mines well spring tank dam barrage trail trails ranch valley ridge canyon gulch corporate county township municipal state national geological survey department interior library projection control contour interval datum edited checked field produced original improved unimproved highway quadrangle archive golf club aerodrome airport piscine stade tennis musee museum mairie poste usine fabrik industrie zoning canal river riviere ruisseau nature monument stele calvaire croix fontaine source panneau info information distance denivele altitude metres topographic historical provisional united states usgs').split(' '));
/* ceux qu'on retire devant un nom ; un lac, un col ou un sommet garde le sien : la carte l'écrit en entier */
const DEVANT = /^(bois|foret|domaniale|communale|ferme|moulin|chapelle|eglise|abbaye|rue|route|avenue|chemin|sentier|place|parking|gare|depart|arrivee|ravito|zone|reserve|naturelle|camping|circuit|boucle|wald|strasse|bahnhof|straat|station|road|street)$/;
const vide = (m) => VIDES.has(m) || (m.length > 6 && [...VIDES].some((v) => v.length > 6 && ressemble(m, v) > .74)); /* même mal lu */
const LIENS = /^(de la|de l|des|de|du|d|la|le|les|l|the|of|von der|vom|von|van de|van den|van|den|het|der|die|das|am|im|di|del|della)\s+/;
/** Noms à chercher, du plus sûr au moins sûr : { q, plat, note, x, y }. */
export function nomsUtiles(textes, max = 14) {
  /* un nom de village est écrit plus gros que le reste */
  const o = [], hs = textes.map((t) => t.h || 1).sort((a, b) => a - b), h = hs[hs.length >> 1] || 1; for (const t of textes) {
    if (t.note < .7 || /\d|www|\.com|@/.test(t.texte)) continue; let q = t.texte.replace(/[^\p{L}\s'’-]/gu, ' ').replace(/\s+/g, ' ').trim(), p = plat(q), avant; do { avant = p; const m = p.match(LIENS), g = p.split(' ')[0]; if (m) { q = q.slice(m[0].length); p = p.slice(m[0].length); } else if ((DEVANT.test(g) || (!VIDES.has(g) && vide(g))) && p.includes(' ')) { q = q.slice(g.length + 1); p = p.slice(g.length + 1); } } while (p !== avant);
    { const m = p.split(' '); while (m.length > 1 && VIDES.has(m.at(-1)) && !/^(mont|lac|see|berg|lake|hill|park|wood|bos|laan|bach|hof)$/.test(m.at(-1))) { m.pop(); q = q.split(' ').slice(0, -1).join(' '); } if (m.length > 5) continue; p = m.join(' '); }
    const l = p.replace(/ /g, '').length; if (l < 4 || p.split(' ').every((m) => m.length < 3 || vide(m)) || !/[aeiouyæøœ]/.test(p) || /(.)\1\1/.test(p)) continue; const note = t.note * Math.min(1.35, Math.max(.8, .6 + .4 * (t.h || h) / h)) * Math.min(1, .5 + l / 16) * (/^\p{Lu}/u.test(q) ? 1 : .8), d = o.find((x) => x.plat === p || ressemble(x.plat, p) > .85); if (d) { if (d.note < note) Object.assign(d, { q, plat: p, note, x: t.x, y: t.y }); d.note = Math.min(1.5, d.note + .02); } else o.push({ q, plat: p, note, x: t.x, y: t.y });
  } return o.sort((a, b) => b.note - a.note).slice(0, max);
}
/**
 * Régions possibles. `trouves[i]` : lieux du monde proposés pour noms[i] ({ nom, lon, lat }).
 * Une région vaut par le nombre de noms différents qu'elle réunit.
 */
export function regions(noms, trouves, { rayon = 35000, pres = null, poids = .25, max = 8 } = {}) {
  const l = noms.flatMap((n, i) => trouves[i].map((q, k) => ({ i, lon: q.lon, lat: q.lat, nom: q.nom, note: n.note * Math.max(0, (ressemble(n.plat, plat(q.nom)) - .6) / .4) / (1 + k * .06) })).filter((q) => q.note > .05)), o = [];
  for (const c of l) { const m = new Map(); for (const q of l) { if (Math.abs(q.lat - c.lat) > rayon / 1e5) continue; const d = haversine([c.lon, c.lat], [q.lon, q.lat]); if (d < rayon && (m.get(q.i)?.note ?? 0) < q.note) m.set(q.i, q); } const v = [...m.values()], d = pres ? haversine([pres.lon, pres.lat], [c.lon, c.lat]) : 0; o.push({ lon: c.lon, lat: c.lat, noms: v, note: v.reduce((s, q) => s + q.note, 0) + (v.length - 1) * .5 + (pres ? poids * Math.exp(-d / 3e5) : 0) }); }
  o.sort((a, b) => b.note - a.note); const r = []; for (const c of o) if (r.length < max && !r.some((q) => haversine([q.lon, q.lat], [c.lon, c.lat]) < rayon)) r.push(c); return r;
}
/**
 * Confronte une région aux noms de la carte (`carte` : { nom, lon, lat }) : même un nom mal lu y retrouve le sien.
 * Renvoie la région avec son centre probable, et les noms reconnus.
 */
export function confirme(region, noms, carte) {
  const l = carte.map((q) => ({ ...q, plat: plat(q.nom) })), v = []; for (const n of noms) { let m = null, s = .74; for (const q of l) { const k = ressemble(n.plat, q.plat) - haversine([region.lon, region.lat], [q.lon, q.lat]) / 1e6; if (k > s) { s = k; m = q; } } if (m) v.push({ ...m, x: n.x, y: n.y, sur: s * n.note }); }
  if (!v.length) return { ...region, reconnus: [] }; /* le centre : le groupe de noms le plus serré */
  const g = v.map((a) => v.filter((b) => haversine([a.lon, a.lat], [b.lon, b.lat]) < 20000)).sort((a, b) => b.reduce((s, q) => s + q.sur, 0) - a.reduce((s, q) => s + q.sur, 0))[0], S = g.reduce((s, q) => s + q.sur, 0);
  return { ...region, lon: g.reduce((s, q) => s + q.lon * q.sur, 0) / S, lat: g.reduce((s, q) => s + q.lat * q.sur, 0) / S, note: region.note + S, reconnus: g };
}

/**
 * Place approximative du plan, quand deux noms reconnus sont assez loin l'un de l'autre : centre, largeur au sol et écart des autres noms.
 * Le nom écrit n'est pas exactement sur le lieu : ce n'est qu'un point de départ.
 */
export function pose(reconnus, taille) {
  let m = null; const D = Math.max(taille.l, taille.h), U = 111320, vus = new Set(), l = reconnus.filter((q) => { const c = q.nom + Math.round(q.x / D * 20) + '/' + Math.round(q.y / D * 20); return !vus.has(c) && vus.add(c); });
  for (const a of l) for (const b of l) {
    if (a === b || a.nom === b.nom) continue; const px = b.x - a.x, py = a.y - b.y, d = Math.hypot(px, py), k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), gx = (b.lon - a.lon) * U * k, gy = (b.lat - a.lat) * U, g = Math.hypot(gx, gy); if (d < D * .15 || g < 300) continue;
    const t = ((Math.atan2(gy, gx) - Math.atan2(py, px) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, e = g / d, L = e * taille.l; if (Math.abs(t) > .35 || L < 1200 || L > 90000) continue;
    const pt = (x, y) => { const u = x - a.x, v = a.y - y; return { lon: a.lon + (u * Math.cos(t) - v * Math.sin(t)) * e / U / k, lat: a.lat + (u * Math.sin(t) + v * Math.cos(t)) * e / U }; };
    const ok = l.filter((q) => { const r = pt(q.x, q.y); return haversine([r.lon, r.lat], [q.lon, q.lat]) < L * .06 + 400; }).length, note = ok + d / D - Math.abs(t); if (!m || note > m.note) m = { note, ok, ...pt(taille.l / 2, taille.h / 2), largeur: L };
  } return m;
}
