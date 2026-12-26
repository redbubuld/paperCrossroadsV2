/** Photos : lecture (HEIC compris), position GPS, redressement, couleurs, vignettes. */
import { detectCorners } from './calc/cornerdetect.js';
import { rectifiedSize, rectifyMatrix } from './calc/homography.js';
import { coinsTournes } from './calc/calage.js';
import { affineCoins, corrige, lumiere, blanchit, suitBords } from './calc/bords.js';

const COTE = 3000;
export const enBlob = (c, type = 'image/jpeg', q = .9) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('image'))), type, q));
export const toile = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const libere = (c) => { if (c) c.width = c.height = 1; };
export async function image(blob) {
  const u = URL.createObjectURL(blob); try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 0); }
}
export async function enToile(blob, max = Infinity) {
  const i = await image(blob), k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = toile(i.naturalWidth * k, i.naturalHeight * k), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c;
}

/** Lit une photo. Le HEIC des iPhone est converti ici quand le navigateur ne le connaît pas. */
export async function litPhoto(f, { plat = false } = {}) {
  const gps = await positionPhoto(f).catch(() => null); let c;
  try { c = await enToile(f, COTE); } catch {
    const { heicTo, isHeic } = await import('../lib/heic-to.js');
    if (!(await isHeic(f).catch(() => false))) throw Object.assign(new Error('photo'), { code: 'photo' });
    c = await enToile(await heicTo({ blob: f, type: 'image/jpeg', quality: .92 }), COTE);
  }
  const blob = await enBlob(c), m = toile(480, 480 * c.height / c.width); m.getContext('2d').drawImage(c, 0, 0, m.width, m.height); const mini = await enBlob(m, 'image/jpeg', .8); libere(m); const coins = plat ? [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }] : detectCorners(c), l = c.width, h = c.height; libere(c);
  return { blob, mini, fine: Math.max(l, h) >= COTE ? f : null, photo: { l, h }, gps, trouves: !!coins, coins: coins || [{ x: 0, y: 0 }, { x: l, y: 0 }, { x: l, y: h }, { x: 0, y: h }] };
}

/** Position GPS inscrite dans un JPEG (EXIF), ou null. */
export async function positionPhoto(f) {
  const v = new DataView(await f.slice(0, 262144).arrayBuffer()); if (v.getUint16(0) !== 0xffd8) return null;
  for (let o = 2; o + 4 < v.byteLength;) {
    const m = v.getUint16(o), n = v.getUint16(o + 2);
    if (m === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = (a) => v.getUint16(t + a, le), u32 = (a) => v.getUint32(t + a, le);
      const champs = (a) => { const r = {}; for (let i = 0, k = u16(a); i < k; i++) { const e = a + 2 + i * 12; r[u16(e)] = e; } return r; };
      const g = champs(u32(4))[0x8825]; if (!g) return null; const c = champs(u32(g + 8)); if (!c[2] || !c[4]) return null;
      const deg = (e) => { const a = u32(e + 8), q = (i) => u32(a + i * 8) / (u32(a + i * 8 + 4) || 1); return q(0) + q(1) / 60 + q(2) / 3600; }, let_ = (e) => (e ? String.fromCharCode(v.getUint8(t + e + 8)) : '');
      const lat = deg(c[2]) * (let_(c[1]) === 'S' ? -1 : 1), lon = deg(c[4]) * (let_(c[3]) === 'W' ? -1 : 1);
      return Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
    }
    if ((m & 0xff00) !== 0xff00 || m === 0xffda) return null; o += 2 + n;
  }
  return null;
}

/** Redresse la photo selon les coins et le sens. `couleurs` : corrige aussi teinte et ombres. */
export async function redresse(p, blobPhoto, { couleurs = false } = {}) {
  const c = await aPlat(p, blobPhoto, { couleurs }), m = toile(480, 480 * c.height / c.width); m.getContext('2d').drawImage(c, 0, 0, m.width, m.height);
  const r = { plan: await enBlob(c, 'image/jpeg', .9), mini: await enBlob(m, 'image/jpeg', .8), taille: { l: c.width, h: c.height } }; libere(c); libere(m); return r;
}
/** Le plan à plat, dans une toile. `blobPhoto` peut être plus grande que la photo gardée : les coins suivent. */
export async function aPlat(p, blobPhoto, { couleurs = false, cote = 2500 } = {}) {
  const src = await enToile(blobPhoto, 4096), k = src.width / p.photo.l, q = coinsTournes(p.coins.map((e) => ({ x: e.x * k, y: e.y * k })), p.quarts), s = rectifiedSize(q, cote, { width: src.width, height: src.height }), H = rectifyMatrix(q, s.width, s.height);
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height), srcW = src.width, srcH = src.height, jour = couleurs && p.blancs?.length ? lumiere(d.data, srcW, srcH, p.blancs) : null; libere(src); /* la mémoire des téléphones est comptée */
  const buf = await new Promise((ok, ko) => {
    const w = new Worker(new URL('./redresse.worker.js', import.meta.url)); w.onmessage = ({ data }) => { w.terminate(); data.error ? ko(new Error(data.error)) : ok(data.buffer); }; w.onerror = () => { w.terminate(); ko(new Error('redressement')); };
    w.postMessage({ buffer: d.data.buffer, srcW, srcH, H, width: s.width, height: s.height, courbe: p.courbe ? coinsTournes(p.courbe, p.quarts) : null }, [d.data.buffer]);
  });
  const px = new Uint8ClampedArray(buf); if (jour) blanchit(px, s.width, s.height, (x, y) => { const z = H[6] * x + H[7] * y + H[8]; return jour((H[0] * x + H[1] * y + H[2]) / z / srcW, (H[3] * x + H[4] * y + H[5]) / z / srcH); }); else if (couleurs) corrige(px, s.width, s.height);
  const c = toile(s.width, s.height); c.getContext('2d').putImageData(new ImageData(px, s.width, s.height), 0, 0); return c;
}

/** Recale des coins approximatifs (à quelques pour cent près) sur les bords visibles du plan. */
export function affineToile(src, coins) {
  const k = Math.min(1, 1200 / Math.max(src.width, src.height)), c = toile(src.width * k, src.height * k), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
  const r = affineCoins(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, coins.map((q) => ({ x: q.x * k, y: q.y * k }))); libere(c); return r.map((q) => ({ x: Math.min(src.width, q.x / k), y: Math.min(src.height, q.y / k) }));
}
export async function affine(blob, coins) { const c = await enToile(blob), r = affineToile(c, coins); libere(c); return r; }
/** Coins et gondolement, mesurés sur les bords imprimés à partir de ce que l'IA a vu. Renvoie { coins, courbe } ; `courbe` est null si la feuille est plate. */
export async function mesureBords(photo, blob, coins, courbe) {
  const src = await enToile(blob, 1600), k = src.width / photo.l, o = coins.map((q) => ({ x: q.x * k, y: q.y * k })), d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height).data;
  const r = suitBords(d, src.width, src.height, affineToile(src, o), o, courbe); libere(src); console.info('bords', r.courbe ? 'gondolés' : 'droits');
  return { coins: r.coins.map((q) => ({ x: Math.min(photo.l, Math.max(0, q.x / k)), y: Math.min(photo.h, Math.max(0, q.y / k)) })), courbe: r.courbe };
}
