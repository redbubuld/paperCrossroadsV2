/** Affine le calage d'un plan sur les routes, les bois et l'eau de la carte. Tout se passe sur l'appareil. */
import { caler, passages } from './calc/calage.js';
import { applyMatrix, invertMatrix, fitTransform } from './calc/georef.js';
import { litTuile } from './calc/mvt.js';
import { accorde, redresseCoins, resume } from './calc/recale.js';
import { enToile, toile, libere, redresse } from './images.js';
import { tuile } from './carte.js';

const TOUR = 2 * Math.PI * 6378137, COUCHES = ['streets', 'land', 'water_polygons', 'ocean', 'water_lines'];
const LARGEUR = { motorway: 3.4, trunk: 3, primary: 3, secondary: 2.6, tertiary: 2.2, unclassified: 1.6, residential: 1.6, living_street: 1.4, rail: 1.8, light_rail: 1.4, track: 1, path: .8, service: .6, footway: .6, cycleway: .8, pedestrian: 1 };
const rate = (code) => Object.assign(new Error(code), { code });

async function lisTuiles(m, { l, h }) {
  const c = [[0, 0], [l, 0], [l, h], [0, h]].map(([x, y]) => applyMatrix(m, x, y)), X = c.map((a) => a.x / TOUR + .5), Y = c.map((a) => .5 - a.y / TOUR), mx = (Math.max(...X) - Math.min(...X)) * .05, my = (Math.max(...Y) - Math.min(...Y)) * .05; let z = 14, a;
  for (; z > 5; z--) { const n = 2 ** z, f = (v) => Math.min(n - 1, Math.max(0, Math.floor(v * n))); a = [f(Math.min(...X) - mx), f(Math.max(...X) + mx), f(Math.min(...Y) - my), f(Math.max(...Y) + my)]; if ((a[1] - a[0] + 1) * (a[3] - a[2] + 1) <= 42) break; }
  const l_ = []; for (let x = a[0]; x <= a[1]; x++) for (let y = a[2]; y <= a[3]; y++) l_.push([x, y]); let ok = 0; const r = [];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let q; (q = l_.pop());) { try { const b = await tuile(z, q[0], q[1], AbortSignal.timeout(15000)); ok++; if (b.byteLength) r.push({ n: 2 ** z, x: q[0], y: q[1], o: litTuile(b, COUCHES) }); } catch (e) { console.warn('affinage', e); } } }));
  if (!ok) throw rate('reseau'); return r;
}
/** Dessine la carte dans le repère du plan : rouge = routes, vert = bois, bleu = eau. */
function dessine(T, m, w, h, k) {
  const c = toile(w, h), g = c.getContext('2d', { willReadFrequently: true }), i = invertMatrix(m); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
  for (const eau of [0, 1]) for (const t of T) { for (const o of t.o) {
    const bois = o.couche === 'land' && (o.kind === 'forest' || o.kind === 'wood'), bleu = o.couche !== 'land' && o.couche !== 'streets', L = o.couche === 'streets' && !o.tunnel ? LARGEUR[o.kind] : 0; if (bleu !== !!eau || (!bois && !bleu && !L)) continue;
    const u = TOUR / t.n / o.taille, X = (t.x / t.n - .5) * TOUR, Y = (.5 - t.y / t.n) * TOUR; g.beginPath(); for (const l of o.lignes) l.forEach((q, j) => { const p = applyMatrix(i, X + q[0] * u, Y - q[1] * u); g[j ? 'lineTo' : 'moveTo'](p.x * k, p.y * k); });
    if (o.genre === 3) { g.globalAlpha = 1; g.fillStyle = bois ? '#0f0' : '#00f'; g.fill(); } else { g.globalAlpha = bleu ? .8 : Math.min(1, .35 + L / 4); g.strokeStyle = bleu ? '#00f' : '#f00'; g.lineWidth = Math.max(1, (bleu ? 1.6 : L) * k * 1.6 + .5); g.stroke(); } } }
  const d = g.getImageData(0, 0, w, h).data.buffer; libere(c); return d;
}
/** Pose le trait lu par l'IA sur la ligne imprimée. `trait` : lignes [x, y] dans la photo (0 à 1). Renvoie le même trait si la couleur ne se détache pas. */
export async function affineTrait(p, trait, blobPlan) {
  const t = passages(p); if (!t || !trait?.length) return trait; const c = await enToile(blobPlan, 2000), k = c.width / p.taille.l, lignes = trait.map((l) => l.map((q) => t.versPlan(q).map((v) => v * k))), plan = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data.buffer, { width: w, height: h } = c; libere(c);
  const f = new Worker(new URL('./recale.worker.js', import.meta.url), { type: 'module' }), long = (l) => l.reduce((s, q) => s + q.reduce((a, b, i) => (i ? a + Math.hypot(b[0] - q[i - 1][0], b[1] - q[i - 1][1]) : 0), 0), 0);
  try { const r = await new Promise((ok, ko) => { f.onmessage = ({ data }) => (data.e ? ko(new Error(data.e)) : ok(data.l)); f.onerror = () => ko(new Error('trait')); f.postMessage({ plan, w, h, lignes }, [plan]); }), q = r && long(r.lignes) / (long(lignes) || 1); return r && r.part > .5 && q > .75 && q < 1.7 ? r.lignes.map((l) => l.map(([x, y]) => t.versPhoto([x / k, y / k]))) : trait; } finally { f.terminate(); }
}

const NIVEAUX = [{ cote: 520, R: 34, T: 62, nx: 6, tol: 7 }, { cote: 1000, R: 16, T: 70, nx: 9, tol: 7 }, { cote: 1500, R: 12, T: 90, nx: 9, tol: 4 }];

/**
 * Renvoie { points, coins, r } : nouveaux repères, coins corrigés (ou null) et plan redressé qui va avec.
 * Rien n'est changé dans `p`. Lève une erreur de code 'affinage' si le plan ne ressemble pas assez à la carte.
 */
export async function affineCalage(p, blobPlan, blobPhoto, { coins: libres = true } = {}) {
  let q = p, f = caler(p)?.matrix, img = await enToile(blobPlan, 2000), nouveau = null; if (!f) throw rate('affinage'); const T = await lisTuiles(f, p.taille), w = new Worker(new URL('./recale.worker.js', import.meta.url), { type: 'module' });
  const etape = async ({ cote, tol, ...o }) => {
    const k = Math.min(1, cote / Math.max(q.taille.l, q.taille.h)), L = Math.round(q.taille.l * k), H = Math.round(q.taille.h * k); if (Math.min(L, H) < (o.R + o.T) * 2 + 30) { const m = Math.min(L, H) / 2 - 16; o.T = Math.round(m * .66); o.R = Math.round(m * .3); } const c = toile(L, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, L, H); const plan = g.getImageData(0, 0, L, H).data.buffer, carte = dessine(T, f, L, H, k); libere(c);
    const r = await new Promise((ok, ko) => { w.onmessage = ({ data }) => (data.e ? ko(new Error(data.e)) : ok(data.l)); w.onerror = () => ko(new Error('recale')); w.postMessage({ plan, carte, w: L, h: H, o }, [plan, carte]); });
    const a = accorde(r, f, k, tol); if (!a) throw rate('affinage'); f = a.matrix; return a;
  };
  try {
    let a = await etape(NIVEAUX[0]); a = await etape(NIVEAUX[1]); const c = libres && redresseCoins(a, q.taille);
    if (c && c.bouge > Math.max(q.taille.l, q.taille.h) * .0015) {
      const t = passages(q), n = { ...q, coins: c.coins.map(({ x, y }) => { const [u, v] = t.versPhoto([x, y]); return { x: u * p.photo.l, y: v * p.photo.h }; }) }; n.coins = n.coins.map((_, i) => n.coins[(i + (q.quarts || 0)) % 4]);
      if (n.coins.every((e) => e.x > -p.photo.l * .02 && e.y > -p.photo.h * .02 && e.x < p.photo.l * 1.02 && e.y < p.photo.h * 1.02)) {
        nouveau = await redresse(n, blobPhoto, { couleurs: p.couleurs }); n.taille = nouveau.taille; const u = passages(n), v = a.bons.map((b) => { const [x, y] = u.versPlan(t.versPhoto([b.pixel.x, b.pixel.y])); return { pixel: { x, y }, gps: b.gps }; }); f = fitTransform(v, 'affine').matrix; q = n; libere(img); img = await enToile(nouveau.plan, 2000);
      }
    }
    const fin = await etape(NIVEAUX[2]), t = passages(q);
    return { points: resume(fin, q.taille).map(({ pixel, gps }) => ({ p: t.versPhoto([pixel.x, pixel.y]), gps })), coins: nouveau ? q.coins : null, r: nouveau, metres: fin.ecart, sur: `${fin.bons.length}/${fin.total}` };
  } finally { w.terminate(); libere(img); }
}
