/**
 * Affine un calage approximatif en comparant le plan à la carte, morceau par morceau : routes, bois et eau.
 * Aucune IA, aucun envoi. Les images arrivent en 3 couches (routes, bois, eau) dessinées dans le même repère que le plan.
 */
import { fitTransform, applyMatrix, invertMatrix, mercToLonLat } from './georef.js';
import { applyHomography, homographyFromPoints, isConvexQuad } from './homography.js';
import { solveLinear } from './linalg.js';

/** Moyenne glissante carrée, en place des grands flous. */
export function flou(s, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let a = 0, n = 0; for (let x = 0; x < Math.min(r, w); x++) { a += s[y * w + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { a += s[y * w + x + r]; n++; } if (x - r - 1 >= 0) { a -= s[y * w + x - r - 1]; n--; } t[y * w + x] = a / n; } }
  for (let x = 0; x < w; x++) { let a = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { a += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { a += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { a -= t[(y - r - 1) * w + x]; n--; } o[y * w + x] = a / n; } }
  return o;
}

/** Couches du plan : détails fins (routes), vert (bois), bleu (eau). */
export function couchesPlan(px, w, h) {
  const n = w * h, C = [0, 1, 2].map(() => new Float32Array(n)); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) C[k][i] = px[i * 4 + k];
  const D = C.map((c) => { const a = flou(c, w, h, 1), b = flou(c, w, h, 5); return a.map((v, i) => Math.abs(v - b[i])); }), l = new Float32Array(n), v = new Float32Array(n), e = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = C[0][i], g = C[1][i], b = C[2][i], s = r + g + b + 60; l[i] = Math.min(60, D[0][i] + D[1][i] + D[2][i]); v[i] = (2 * g - r - b) / s; e[i] = (2 * b - r - g) / s; }
  return [flou(l, w, h, 1), flou(v, w, h, 2), flou(e, w, h, 1)];
}
export const couchesCarte = (px, w, h) => [0, 1, 2].map((k) => { const c = new Float32Array(w * h); for (let i = 0; i < c.length; i++) c[i] = px[i * 4 + k]; return flou(c, w, h, k === 1 ? 2 : 1); });

/** Décalage qui superpose le mieux un morceau du plan et la carte. */
function morceau(P, M, w, h, cx, cy, T, R, pas) {
  const L = 2 * R + 1, S = new Float32Array(L * L); let poids = 0;
  for (let c = 0; c < 3; c++) {
    const val = [], ou = []; let m = 0, m2 = 0; for (let y = cy - T; y < cy + T; y += pas) for (let x = cx - T; x < cx + T; x += pas) { const o = y * w + x, v = P[c][o]; val.push(v); ou.push(o); m += v; m2 += v * v; }
    const n = val.length, mo = m / n, et = Math.sqrt(m2 / n - mo * mo); if (et < (c ? .004 : .6)) continue; const A = Float32Array.from(val, (v) => (v - mo) / et), O = Int32Array.from(ou), Q = M[c];
    let mv = 0, mm = 0; for (const o of ou) { mm += Q[o]; mv += Q[o] * Q[o]; } mv = Math.sqrt(Math.max(0, mv / n - (mm / n) ** 2)); const k = [1, .8, .8][c] * Math.min(1, mv / 18); if (k < .1) continue; poids += k;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const d = dy * w + dx; let s = 0, a = 0, b = 0; for (let i = 0; i < n; i++) { const q = Q[O[i] + d]; s += A[i] * q; a += q; b += q * q; } const v = b / n - (a / n) ** 2; if (v > 1) S[(dy + R) * L + dx + R] += k * s / n / Math.sqrt(v); }
  }
  if (!poids) return null; let b = -9, bi = 0; for (let i = 0; i < S.length; i++) if (S[i] > b) { b = S[i]; bi = i; } const bx = bi % L, by = (bi / L) | 0; let second = -9; for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) if (Math.max(Math.abs(x - bx), Math.abs(y - by)) > Math.max(3, R / 5) && S[y * L + x] > second) second = S[y * L + x];
  if (!bx || !by || bx === L - 1 || by === L - 1) return null; const fin = (a, m, z) => { const d = a - 2 * m + z; return d < 0 ? .5 * (a - z) / d : 0; };
  return { dx: bx - R + fin(S[bi - 1], b, S[bi + 1]), dy: by - R + fin(S[bi - L], b, S[bi + L]), note: b / Math.max(1, poids), net: (b - second) / Math.max(1, poids) };
}

/** Compare tous les morceaux. Renvoie les paires { pixel (plan, 0-1), vers (même repère, après décalage) }. */
export function compare(P, M, w, h, { R, T, nx = 7 }) {
  const o = [], bord = R + T + 2, pas = Math.max(1, Math.round(T / 24)), ny = Math.max(3, Math.round(nx * h / w)); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const cx = Math.round(bord + (w - 2 * bord) * i / (nx - 1)), cy = Math.round(bord + (h - 2 * bord) * j / (ny - 1)), r = morceau(P, M, w, h, cx, cy, T, R, pas); if (r) o.push({ x: cx, y: cy, ...r }); }
  return o;
}

/** Garde les morceaux d'accord entre eux et rend le nouveau calage, ou null si le plan ne ressemble pas à la carte. */
export function accorde(paires, f, k, tol, final) {
  const l = paires.filter((p) => p.note > .12 && p.net > .015).map((p) => { const g = applyMatrix(f, (p.x + p.dx) / k, (p.y + p.dy) / k), m = mercToLonLat(g.x, g.y); return { pixel: { x: p.x / k, y: p.y / k }, gps: m, merc: g, avant: applyMatrix(f, p.x / k, p.y / k), poids: p.net + p.note * .2 }; });
  if (l.length < 6) return null; const mpp = Math.sqrt(Math.abs(f.a * f.e - f.b * f.d)), seuil = tol * mpp / k, bons = (m) => l.filter((q) => { const g = applyMatrix(m, q.pixel.x, q.pixel.y); return Math.hypot(g.x - q.merc.x, g.y - q.merc.y) < seuil; }); let top = null, note = 0;
  /* chaque paire propose un petit mouvement d'ensemble (décalage, rotation, échelle) par rapport au calage actuel ; le plus soutenu gagne */
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const A = l[i], B = l[j], x = B.avant.x - A.avant.x, y = B.avant.y - A.avant.y, X = B.merc.x - A.merc.x, Y = B.merc.y - A.merc.y, n = x * x + y * y; if (n < (seuil * 4) ** 2) continue; const c = (x * X + y * Y) / n, s = (x * Y - y * X) / n, e = Math.hypot(c, s); if (e < .85 || e > 1.18) continue;
    const b = l.filter((q) => { const u = q.avant.x - A.avant.x, v = q.avant.y - A.avant.y; return Math.hypot(A.merc.x + c * u - s * v - q.merc.x, A.merc.y + s * u + c * v - q.merc.y) < seuil; }), z = b.reduce((a, q) => a + q.poids, 0); if (z > note) { note = z; top = b; }
  }
  if (!top || top.length < Math.max(5, l.length * .3)) return null; let m; for (let t = 0; t < 4; t++) { m = fitTransform(top, top.length > 5 ? 'affine' : 'similarity'); if (!m) return null; const b = bons(m.matrix); if (b.length < 5) return null; top = b; }
  const e = top.map((q) => { const g = applyMatrix(m.matrix, q.pixel.x, q.pixel.y); return Math.hypot(g.x - q.merc.x, g.y - q.merc.y); }); return { matrix: m.matrix, bons: top, total: l.length, ecart: Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length) };
}

/** Homographie des moindres carrés entre des points du plan et le sol, dans des unités centrées pour rester stable. */
function homographie(l, m, cote) {
  const inv = invertMatrix(m), pts = l.map((q) => { const v = applyMatrix(inv, q.merc.x, q.merc.y); return { x: q.pixel.x / cote, y: q.pixel.y / cote, X: v.x / cote, Y: v.y / cote, w: 1 }; }); let H;
  for (let t = 0; t < 6; t++) {
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), b = new Array(8).fill(0);
    for (const { x, y, X, Y, w } of pts) for (const [r, v] of [[[x, y, 1, 0, 0, 0, -x * X, -y * X], X], [[0, 0, 0, x, y, 1, -x * Y, -y * Y], Y]]) for (let i = 0; i < 8; i++) { b[i] += w * r[i] * v; for (let j = 0; j < 8; j++) A[i][j] += w * r[i] * r[j]; }
    const h = solveLinear(A, b); if (!h) return null; H = [...h, 1]; for (const p of pts) { const q = applyHomography(H, p.x, p.y); p.e = Math.hypot(q.x - p.X, q.y - p.Y); p.w = 1 / (1 + (p.e / .0025) ** 2); }
  }
  return { H, surs: pts.filter((p) => p.e < .006).length };
}
/** Quatre coins du plan corrigés (en pixels du plan actuel) pour que le redressement suive vraiment la carte ; null si le doute est permis. */
export function redresseCoins(accord, taille) {
  const { l, h } = taille, cote = Math.max(l, h), r = homographie(accord.bons, accord.matrix, cote); if (!r || r.surs < 14 || r.surs < accord.bons.length * .6) return null;
  const xs = accord.bons.map((q) => q.pixel.x), ys = accord.bons.map((q) => q.pixel.y); if (Math.max(...xs) - Math.min(...xs) < l * .55 || Math.max(...ys) - Math.min(...ys) < h * .55) return null;
  /* endroits du plan actuel qui tombent, au sol, sur les coins d'un vrai rectangle */
  const rect = [{ x: 0, y: 0 }, { x: l, y: 0 }, { x: l, y: h }, { x: 0, y: h }].map((c) => ({ x: c.x / cote, y: c.y / cote })), I = homographyFromPoints(rect.map((c) => applyHomography(r.H, c.x, c.y)), rect); if (!I) return null;
  const n = rect.map((c) => { const q = applyHomography(I, c.x, c.y); return { x: q.x * cote, y: q.y * cote }; }), d = Math.max(...n.map((q, i) => Math.hypot(q.x - rect[i].x * cote, q.y - rect[i].y * cote))); return d < cote * .06 && isConvexQuad(n) ? { coins: n, bouge: d } : null;
}

/** Quelques repères bien répartis, chacun moyenné avec ses voisins pour gommer les petites erreurs de mesure. */
export function resume(accord, taille, n = 8) {
  const l = accord.bons, e = l.map((q) => { const g = applyMatrix(accord.matrix, q.pixel.x, q.pixel.y); return [q.merc.x - g.x, q.merc.y - g.y]; }), pris = [], c = { x: taille.l / 2, y: taille.h / 2 }, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); if (!l.length) return [];
  pris.push(l.reduce((m, q, i) => (d(q.pixel, c) > d(l[m].pixel, c) ? i : m), 0)); while (pris.length < Math.min(n, l.length)) { let b = -1, m = 0; l.forEach((q, i) => { const v = Math.min(...pris.map((k) => d(q.pixel, l[k].pixel))); if (v > m) { m = v; b = i; } }); if (b < 0) break; pris.push(b); }
  return pris.map((i) => { const v = l.map((q, k) => [d(q.pixel, l[i].pixel), k]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((a) => a[1]), g = applyMatrix(accord.matrix, l[i].pixel.x, l[i].pixel.y), m = (a) => v.reduce((s, k) => s + e[k][a], 0) / v.length; return { pixel: l[i].pixel, gps: mercToLonLat(g.x + m(0), g.y + m(1)) }; });
}
