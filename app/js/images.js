/** Photos : lecture (HEIC compris), position GPS, redressement, couleurs, vignettes. */
import { detectCorners } from './calc/cornerdetect.js';
import { rectifiedSize, rectifyMatrix } from './calc/homography.js';
import { coinsTournes } from './calc/calage.js';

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
export async function litPhoto(f) {
  const gps = await positionPhoto(f).catch(() => null); let c;
  try { c = await enToile(f, COTE); } catch {
    const { heicTo, isHeic } = await import('../lib/heic-to.js');
    if (!(await isHeic(f).catch(() => false))) throw Object.assign(new Error('photo'), { code: 'photo' });
    c = await enToile(await heicTo({ blob: f, type: 'image/jpeg', quality: .92 }), COTE);
  }
  const blob = await enBlob(c); const coins = detectCorners(c), l = c.width, h = c.height; libere(c);
  return { blob, photo: { l, h }, gps, trouves: !!coins, coins: coins || [{ x: 0, y: 0 }, { x: l, y: 0 }, { x: l, y: h }, { x: 0, y: h }] };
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
  const src = await enToile(blobPhoto), q = coinsTournes(p.coins, p.quarts), s = rectifiedSize(q, 2500, { width: src.width, height: src.height }), H = rectifyMatrix(q, s.width, s.height);
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height);
  const buf = await new Promise((ok, ko) => {
    const w = new Worker(new URL('./redresse.worker.js', import.meta.url)); w.onmessage = ({ data }) => { w.terminate(); data.error ? ko(new Error(data.error)) : ok(data.buffer); }; w.onerror = () => { w.terminate(); ko(new Error('redressement')); };
    w.postMessage({ buffer: d.data.buffer, srcW: src.width, srcH: src.height, H, width: s.width, height: s.height }, [d.data.buffer]);
  });
  libere(src); const px = new Uint8ClampedArray(buf); if (couleurs) corrige(px, s.width, s.height);
  const c = toile(s.width, s.height); c.getContext('2d').putImageData(new ImageData(px, s.width, s.height), 0, 0);
  const m = toile(480, 480 * s.height / s.width); m.getContext('2d').drawImage(c, 0, 0, m.width, m.height);
  const r = { plan: await enBlob(c, 'image/jpeg', .9), mini: await enBlob(m, 'image/jpeg', .8), taille: { l: s.width, h: s.height } }; libere(c); libere(m); return r;
}

/** Teinte du papier ramenée au blanc, ombres larges adoucies, contraste étiré. Travaille sur place. */
export function corrige(px, w, h) {
  const n = 12, G = new Float32Array(n * n * 3);
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) { // clarté haute (90e centile) de chaque case
    const v = [[], [], []]; for (let y = (gy * h / n) | 0; y < ((gy + 1) * h / n) | 0; y += Math.max(1, (h / n / 24) | 0)) for (let x = (gx * w / n) | 0; x < ((gx + 1) * w / n) | 0; x += Math.max(1, (w / n / 24) | 0)) { const o = (y * w + x) * 4; for (let k = 0; k < 3; k++) v[k].push(px[o + k]); }
    for (let k = 0; k < 3; k++) { v[k].sort((a, b) => a - b); G[(gy * n + gx) * 3 + k] = v[k][(v[k].length * .9) | 0] || 1; }
  }
  const blanc = [0, 1, 2].map((k) => { const t = []; for (let i = 0; i < n * n; i++) t.push(G[i * 3 + k]); return t.sort((a, b) => a - b)[(t.length * .85) | 0]; });
  const lum = new Float32Array(n * n); for (let i = 0; i < n * n; i++) lum[i] = (G[i * 3] + G[i * 3 + 1] + G[i * 3 + 2]) / (blanc[0] + blanc[1] + blanc[2]);
  let L = lum; for (let t = 0; t < 3; t++) { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, c = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < n && Y < n) { s += L[Y * n + X]; c++; } } o[y * n + x] = s / c; } L = o; }
  const gain = blanc.map((b) => Math.min(1.9, 242 / b));
  for (let y = 0, o = 0; y < h; y++) { const fy = Math.min(n - 1.001, Math.max(0, (y + .5) * n / h - .5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < w; x++, o += 4) { const fx = Math.min(n - 1.001, Math.max(0, (x + .5) * n / w - .5)), x0 = fx | 0, tx = fx - x0, i = y0 * n + x0, s = (L[i] * (1 - tx) + L[i + 1] * tx) * (1 - ty) + (L[i + n] * (1 - tx) + L[i + n + 1] * tx) * ty;
      const e = Math.min(1.6, Math.pow(1 / Math.max(.3, s), .5)); for (let k = 0; k < 3; k++) { const v = px[o + k] * gain[k] * e; px[o + k] = v < 255 ? (v - 12) * 1.05 : 255; } } }
}
