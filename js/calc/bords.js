import { homographyFromPoints, applyHomography, bombe } from './homography.js';
import { solveLinear } from './linalg.js';
/** Affine des coins approximatifs : chaque côté est recalé sur le bord net du plan le plus proche. */

/** px : RGBA d'une photo réduite. coins : [{x,y}×4] dans cette image, dans l'ordre. Renvoie les coins affinés. */
const SEUIL = 16;
export function affineCoins(px, w, h, coins, { rayon = .06 } = {}) {
  const R = Math.max(6, Math.round(Math.max(w, h) * rayon)), N = 72, E = 5, C = [0, 1, 2, 3].map((i) => ({ x: (coins[0].x + coins[1].x + coins[2].x + coins[3].x) / 4, y: (coins[0].y + coins[1].y + coins[2].y + coins[3].y) / 4 }))[0];
  const nets = [], droites = coins.map((a, i) => {
    const b = coins[(i + 1) % 4], L = Math.hypot(b.x - a.x, b.y - a.y); nets[i] = false; if (L < 40) return [a, b]; let nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L; if ((C.x - a.x) * nx + (C.y - a.y) * ny > 0) { nx = -nx; ny = -ny; } /* vers l'extérieur */
    /* pour chaque point du côté et chaque décalage : force de la marche de couleur entre dedans et dehors */
    const G = new Float32Array(N * (2 * R + 1)), larg = 2 * (R + E) + 1, P = new Float32Array(larg * 3), dehors = new Uint8Array(N * (2 * R + 1)), M = new Float32Array(N * (2 * R + 1) * 3);
    for (let k = 0; k < N; k++) {
      const t = .04 + .92 * k / (N - 1), X = a.x + (b.x - a.x) * t, Y = a.y + (b.y - a.y) * t; let hors = false;
      for (let d = -R - E; d <= R + E; d++) { const x = Math.round(X + nx * d), y = Math.round(Y + ny * d), o = (d + R + E) * 3; if (x < 0 || y < 0 || x >= w || y >= h) { P[o] = P[o + 1] = P[o + 2] = NaN; hors = true; } else { const q = (y * w + x) * 4; P[o] = px[q]; P[o + 1] = px[q + 1]; P[o + 2] = px[q + 2]; } }
      for (let d = -R; d <= R; d++) { let s = 0; for (let c = 0; c < 3; c++) { let i1 = 0, i2 = 0; for (let e = 1; e <= E; e++) { i1 += P[(d + R + E - e) * 3 + c]; i2 += P[(d + R + E + e) * 3 + c]; } s += Math.abs(i1 - i2) / E; M[(k * (2 * R + 1) + d + R) * 3 + c] = i2 / E; } if (Number.isNaN(s)) { s = 0; dehors[k * (2 * R + 1) + d + R] = 1; } G[k * (2 * R + 1) + d + R] = Math.min(60, s); }
    }
    /* un vrai bord : marche nette partout, et une marge unie juste dehors */
    const note = (u, v) => { let s = 0, n = 0, uni = 0, av = -1; for (let k = 0; k < N; k++) { const d = u + (v - u) * k / (N - 1), i = Math.round(d) + R; if (i < 0 || i > 2 * R) return 0; const g = k * (2 * R + 1) + i; if (dehors[g]) { av = -1; continue; } s += Math.min(28, G[g]) + (G[g] > 14 ? 10 : 0); n++; if (av >= 0) uni += Math.min(40, Math.abs(M[g * 3] - M[av * 3]) + Math.abs(M[g * 3 + 1] - M[av * 3 + 1]) + Math.abs(M[g * 3 + 2] - M[av * 3 + 2])); av = g; } return n < N * .7 ? 0 : (s - uni * .9) / n * (1 - .2 * (Math.abs(u) + Math.abs(v)) / (2 * R)); };
    let best = [0, 0], m = note(0, 0); const base = m; for (let u = -R; u <= R; u += 2) for (let v = -R; v <= R; v += 2) { const s = note(u, v); if (s > m) { m = s; best = [u, v]; } }
    for (const [cu, cv] of [[...best]]) for (let u = cu - 2; u <= cu + 2; u += .5) for (let v = cv - 2; v <= cv + 2; v += .5) { const s = note(u, v); if (s > m) { m = s; best = [u, v]; } }
    nets[i] = m >= SEUIL; if (!nets[i]) best = [0, 0]; const p = (t, d) => ({ x: a.x + (b.x - a.x) * t + nx * d, y: a.y + (b.y - a.y) * t + ny * d }); return [p(.04, best[0]), p(.96, best[1])];
  });
  /* un seul côté invisible (plan coupé par le cadre) : on le déduit de la perspective des trois autres */
  const manque = nets.indexOf(false); if (manque >= 0 && nets.filter(Boolean).length === 3) droites[manque] = deduit(droites[(manque + 3) % 4], droites[(manque + 2) % 4], droites[(manque + 1) % 4], droites[manque], w, h);
  const croise = ([a, b], [c, d]) => { const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y }, z = r.x * s.y - r.y * s.x; if (Math.abs(z) < 1e-6) return null; const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / z; return { x: a.x + r.x * t, y: a.y + r.y * t }; };
  return coins.map((c, i) => { const q = croise(droites[(i + 3) % 4], droites[i]); if (!q || Math.hypot(q.x - c.x, q.y - c.y) > R * 2.2) return { ...c }; return { x: Math.min(w, Math.max(0, q.x)), y: Math.min(h, Math.max(0, q.y)) }; });
}

/** Quatrième côté d'un rectangle vu en perspective, d'après les trois autres et une focale de téléphone ; il passe près du côté proposé et reste dans la photo. */
function deduit(gauche, oppose, droite, propose, w, h) {
  const f = .75 * Math.max(w, h), cx = w / 2, cy = h / 2, lg = ([a, b]) => [a.y - b.y, b.x - a.x, a.x * b.y - b.x * a.y], v = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const V = v(lg(gauche), lg(droite)), [p, q] = oppose, d = { x: q.x - p.x, y: q.y - p.y }, A = V[0] - cx * V[2], B = V[1] - cy * V[2], den = A * d.x + B * d.y, t = -(A * (p.x - cx) + B * (p.y - cy) + f * f * V[2]) / den;
  const loin = !Number.isFinite(t) || Math.abs(t) > 1e5, F = loin ? [d.x, d.y, 0] : [p.x + d.x * t, p.y + d.y * t, 1], m = { x: (propose[0].x + propose[1].x) / 2, y: (propose[0].y + propose[1].y) / 2 }, o = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  for (let k = 0; k <= 40; k++) { const c = { x: m.x + (o.x - m.x) * k * .005, y: m.y + (o.y - m.y) * k * .005 }, l = v([c.x, c.y, 1], F), pt = (s) => { const z = v(l, lg(s)); return { x: z[0] / z[2], y: z[1] / z[2] }; }, a = pt(gauche), b = pt(droite); if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return propose; if ([a, b].every((e) => e.x >= -1 && e.y >= -1 && e.x <= w + 1 && e.y <= h + 1)) return [a, b]; }
  return propose;
}

/* bombement [a, b] qui épouse des écarts [t, d], une fois la droite entre les bouts retirée */
export function ajusteBombe(l) { let A = 0, B = 0, C = 0, D = 0, E = 0; for (const [t, d] of l) { const p = 4 * t * (1 - t), q = p * (2 * t - 1); A += p * p; B += p * q; C += q * q; D += p * d; E += q * d; } const z = A * C - B * B; return Math.abs(z) < 1e-12 ? [0, 0] : [(D * C - E * B) / z, (E * A - D * B) / z]; }
const U4 = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], DEHORS = [(q) => -q.y, (q) => q.x - 1, (q) => q.y - 1, (q) => -q.x], SUR = [(t, d) => [t, -d], (t, d) => [1 + d, t], (t, d) => [1 - t, 1 + d], (t, d) => [-d, 1 - t]];
const N = 64, E = 5, PLAT = [0, 0], mediane = (l) => l.sort((a, b) => a - b)[l.length >> 1] || 0;
/* force du bord autour d'un côté : marche de couleur entre le plan et une marge unie, de la même couleur tout du long */
function force(px, w, h, B, i, pli, R) {
  const S = 2 * R + 1, F = new Float32Array(N * S), M = new Float32Array(N * S * 3).fill(NaN), base = [];
  for (let k = 0; k < N; k++) {
    const t = .03 + .94 * k / (N - 1), a = applyHomography(B, ...SUR[i](t, bombe(pli, t))), b = applyHomography(B, ...SUR[i](t, bombe(pli, t) + .01)), n = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (b.x - a.x) / n, ny = (b.y - a.y) / n, P = new Float32Array((S + 2 * E) * 3).fill(NaN); base.push({ t, a, nx, ny });
    for (let d = -R - E; d <= R + E; d++) { let n = 0, r = [0, 0, 0]; for (let e = -1; e <= 1; e++) { const x = Math.round(a.x + nx * d - ny * e), y = Math.round(a.y + ny * d + nx * e); if (x < 0 || y < 0 || x >= w || y >= h) continue; const o = (y * w + x) * 4; r[0] += px[o]; r[1] += px[o + 1]; r[2] += px[o + 2]; n++; } if (n) for (let q = 0; q < 3; q++) P[(d + R + E) * 3 + q] = r[q] / n; }
    for (let d = -R; d <= R; d++) { let s = 0, uni = 0; for (let q = 0; q < 3; q++) { let dedans = 0, hors = 0, mi = 255, ma = 0; for (let e = 1; e <= E; e++) { dedans += P[(d + R + E - e) * 3 + q]; const z = P[(d + R + E + e) * 3 + q]; hors += z; if (z < mi) mi = z; if (z > ma) ma = z; } s += Math.abs(dedans - hors) / E; uni += ma - mi; M[(k * S + d + R) * 3 + q] = hors / E; } F[k * S + d + R] = s > 0 ? Math.max(0, s - uni * .6) : 0; }
    let m = 60; if (R > 1) for (let d = 0; d < S; d++) m = Math.max(m, F[k * S + d]); for (let d = 0; d < S; d++) F[k * S + d] = R > 1 ? F[k * S + d] * 60 / m : Math.min(60, F[k * S + d]); /* un bord très contrasté garde un sommet net, sans peser plus que les autres */
  }
  return { F, M, S, base };
}
/* couleur de la marge le long d'un chemin, puis force corrigée : une route ou un champ parallèle au bord n'a pas du papier de l'autre côté */
function marge({ F, M, S }, ch) { const G = new Float32Array(F.length); for (let k = 0; k < N; k++) { const m = [0, 1, 2].map((q) => mediane(Array.from({ length: 25 }, (_, e) => k + e - 12).filter((x) => x >= 0 && x < N && F[x * S + ch[x]] > 8).map((x) => M[(x * S + ch[x]) * 3 + q]))); for (let d = 0; d < S; d++) { let e = 0; for (let q = 0; q < 3; q++) e += Math.abs(M[(k * S + d) * 3 + q] - m[q]); G[k * S + d] = Math.max(0, F[k * S + d] - Math.max(0, e - 18) * .8); } } return G; }
function chemin(G, S, R) { /* le plus net, sans à-coups */
  const V = new Float32Array(N * S), de = new Int8Array(N * S); for (let d = 0; d < S; d++) V[d] = G[d]; for (let k = 1; k < N; k++) for (let d = 0; d < S; d++) { let m = -1e9, z = 0; for (let e = -2; e <= 2; e++) { if (d + e < 0 || d + e >= S) continue; const q = V[(k - 1) * S + d + e] - Math.abs(e) * 5; if (q > m) { m = q; z = e; } } V[k * S + d] = m + G[k * S + d] - Math.abs(d - R) * 1.4 / R; de[k * S + d] = z; }
  let d = 0; for (let q = 1; q < S; q++) if (V[(N - 1) * S + q] > V[(N - 1) * S + d]) d = q; const c = []; for (let k = N - 1; k >= 0; k--) { c[k] = d; d += de[k * S + d]; } return c;
}
/* courbe de degré 3, en écartant ce qui s'en éloigne */
function lisse(l, fin) { let v = l, c = null; const f = (t) => c[0] + c[1] * t + c[2] * t * t + c[3] * t ** 3; for (let k = 0; k < 6; k++) { const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0]; for (const [t, d] of v) { const p = [1, t, t * t, t ** 3]; for (let i = 0; i < 4; i++) { b[i] += p[i] * d; for (let j = 0; j < 4; j++) A[i][j] += p[i] * p[j]; } } for (let i = 0; i < 4; i++) A[i][i] += 1e-6; c = solveLinear(A, b); if (!c) return null; const e = (q) => Math.abs(q[1] - f(q[0])), m = mediane(l.map(e)); v = l.filter((q) => e(q) <= Math.max(fin, m * 2.5)); if (v.length < N * .45) return null; } return f; }
/** Netteté de chaque côté d'un cadre, 0 à 60. */
export function nettete(px, w, h, { coins, courbe }) { const B = homographyFromPoints(U4, coins); return [0, 1, 2, 3].map((i) => { if (!B) return 0; const f = force(px, w, h, B, i, courbe?.[i] || PLAT, 1), G = marge(f, Array(N).fill(1)); let n = 0; for (let k = 0; k < N; k++) n += Math.max(G[k * 3], G[k * 3 + 1], G[k * 3 + 2]); return n / N; }); }
/* cadre complet à partir de l'écart de chaque côté au cadre droit `B` : les coins sont là où les bords se croisent */
function assemble(B, F) {
  const bouts = F.map((f) => [f(0), f(1)]), n = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return { coins: U4.map((c, i) => { const p = (i + 3) % 4; return applyHomography(B, c.x + n[i][0] * bouts[i][0] + n[p][0] * bouts[p][1], c.y + n[i][1] * bouts[i][0] + n[p][1] * bouts[p][1]); }), courbe: F.map((f, i) => ajusteBombe(Array.from({ length: 21 }, (_, k) => k / 20).map((t) => [t, f(t) - bouts[i][0] * (1 - t) - bouts[i][1] * t]))) };
}
/* suit chaque bord imprimé depuis un départ ; renvoie des points de la photo pour chaque côté, ou null s'il n'est pas assez net */
function suit(px, w, h, coins, courbe, rayon) {
  const B = homographyFromPoints(U4, coins), R = Math.max(8, Math.round(Math.max(w, h) * rayon)); return coins.map((_, i) => {
    const f = force(px, w, h, B, i, courbe?.[i] || PLAT, R); let G = f.F, ch = chemin(G, f.S, R); for (let k = 0; k < 2; k++) { G = marge(f, ch); ch = chemin(G, f.S, R); }
    const l = ch.flatMap((d, k) => { if (G[k * f.S + d] < 10) return []; const { a, nx, ny } = f.base[k]; return [[a.x + nx * (d - R), a.y + ny * (d - R)]]; }); return l.length >= N * .55 ? l : null;
  });
}
/**
 * Bords imprimés, même courbes. `plat` : coins du cadre droit, en pixels ; `vus` et `courbe` : ce que l'IA a vu, ou null.
 * Chaque côté reste droit sauf si le bord suivi est nettement plus franc. Renvoie { coins, courbe } ; `courbe` est null pour une feuille plate.
 */
export function suitBords(px, w, h, plat, vus = null, courbe = null) {
  const A = homographyFromPoints(plat, U4), B = homographyFromPoints(U4, plat), rien = { coins: plat, courbe: null }; if (!A || !B) return rien; const base = nettete(px, w, h, rien), choix = [0, 1, 2, 3].map((i) => ({ f: () => 0, note: base[i] * 1.05 + .8 }));
  const essais = [() => suit(px, w, h, plat, null, .01), () => courbe && vus && homographyFromPoints(U4, vus) && suit(px, w, h, vus, courbe, .02), ...[.012, .008].map((q) => () => { const c = assemble(B, choix.map((x) => x.f)); return suit(px, w, h, c.coins, c.courbe, q); })]; /* les deux derniers repartent du mieux trouvé : un bord très courbe se suit en plusieurs fois */
  for (const e of essais) { const l = e(); if (!l) continue;
    const F = l.map((p, i) => { const f = p && lisse(p.map(([x, y]) => { const q = applyHomography(A, x, y); return [[q.x, q.y, 1 - q.x, 1 - q.y][i], DEHORS[i](q)]; }), 1.2 / Math.max(w, h)); if (!f) return null; const e = Array.from({ length: 11 }, (_, k) => f(k / 10)); /* tout le côté décalé : c'est un autre bord (celui du papier), pas un pli */ return e.every((d) => Math.abs(d) < .2) && !e.every((d) => d > .006) && !e.every((d) => d < -.006) ? f : null; });
    const c = assemble(B, F.map((f) => f || (() => 0))), n = nettete(px, w, h, c); F.forEach((f, i) => { if (f && n[i] > choix[i].note + .15) choix[i] = { f, note: n[i] }; });
  }
  const r = assemble(B, choix.map((c) => c.f)); return r.courbe.some(([a, b]) => Math.abs(a) + Math.abs(b) * .4 > .003) ? r : rien;
}

/** Papier blanc, ombres larges adoucies, contraste et couleurs ravivés. Travaille sur place. */
export function corrige(px, w, h) {
  const n = 12, G = new Float32Array(n * n), pas = Math.max(1, Math.round(Math.sqrt(w * h / 60000)));
  /* point noir et point blanc de chaque couleur ; les reflets brûlés ne comptent pas */
  const H = [0, 1, 2].map(() => new Uint32Array(256)); let total = 0; const cases = Array.from({ length: n * n }, () => []);
  for (let y = 0; y < h; y += pas) for (let x = 0; x < w; x += pas) { const o = (y * w + x) * 4, r = px[o], g = px[o + 1], b = px[o + 2]; if (r > 246 && g > 246 && b > 246) continue; H[0][r]++; H[1][g]++; H[2][b]++; total++; cases[((y * n / h) | 0) * n + ((x * n / w) | 0)].push(r * .3 + g * .59 + b * .11); }
  if (total < 500) return; const cent = (t, q) => { let s = 0; for (let i = 0; i < 256; i++) { s += t[i]; if (s >= total * q) return i; } return 255; };
  const noir = H.map((t) => Math.min(70, cent(t, .004) * .85)), blanc = H.map((t, k) => Math.max(noir[k] + 60, cent(t, .96)));
  for (let i = 0; i < n * n; i++) { const c = cases[i].sort((a, b) => a - b); G[i] = c.length > 20 ? c[(c.length * .85) | 0] : 0; } const ref = [...G].filter(Boolean).sort((a, b) => a - b), haut = ref[(ref.length * .8) | 0] || 200;
  let L = G.map((v) => (v ? Math.max(.45, Math.min(1.12, v / haut)) : 1)); for (let t = 0; t < 4; t++) { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, c = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < n && Y < n) { s += L[Y * n + X]; c++; } } o[y * n + x] = s / c; } L = o; }
  const T = noir.map((z, k) => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = Math.max(0, (i - z) / (blanc[k] - z)); return t; });
  const courbe = new Uint8ClampedArray(2049); for (let i = 0; i <= 2048; i++) { const v = i / 1024, s = v < 1 ? v * .72 + (v * v * (3 - 2 * v)) * .28 : 1; courbe[i] = Math.round(s * 246 + Math.min(1, Math.max(0, v - 1) * 2) * 9); }
  for (let y = 0, o = 0; y < h; y++) { const fy = Math.min(n - 1.001, Math.max(0, (y + .5) * n / h - .5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < w; x++, o += 4) { const fx = Math.min(n - 1.001, Math.max(0, (x + .5) * n / w - .5)), x0 = fx | 0, tx = fx - x0, i = y0 * n + x0, s = (L[i] * (1 - tx) + L[i + 1] * tx) * (1 - ty) + (L[i + n] * (1 - tx) + L[i + n + 1] * tx) * ty, e = 1 + (1 / s - 1) * .6;
      let r = T[0][px[o]] * e, g = T[1][px[o + 1]] * e, b = T[2][px[o + 2]] * e; const l = r * .3 + g * .59 + b * .11; r = l + (r - l) * 1.4; g = l + (g - l) * 1.4; b = l + (b - l) * 1.4;
      px[o] = courbe[Math.min(2048, Math.max(0, r * 1024)) | 0]; px[o + 1] = courbe[Math.min(2048, Math.max(0, g * 1024)) | 0]; px[o + 2] = courbe[Math.min(2048, Math.max(0, b * 1024)) | 0]; } }
}

/**
 * Couleur du papier vierge en tout point de la photo, d'après des points posés sur du blanc : c'est la lumière qui éclaire le plan.
 * `blancs` : [x, y] de 0 à 1. Les points tombés sur un reflet, une encre ou le décor sont écartés. Renvoie f(x, y) → [r, v, b], ou null s'il en reste trop peu.
 */
export function lumiere(px, w, h, blancs) {
  const R = Math.max(3, Math.round(Math.max(w, h) * .004)), med = (l) => l.sort((a, b) => a - b)[l.length >> 1]; let v = [];
  for (const [x, y] of blancs) {
    const X = Math.round(x * (w - 1)), Y = Math.round(y * (h - 1)), c = [[], [], []]; let brule = 0, n = 0;
    for (let j = Math.max(0, Y - R); j <= Math.min(h - 1, Y + R); j++) for (let i = Math.max(0, X - R); i <= Math.min(w - 1, X + R); i++) { const o = (j * w + i) * 4; n++; if (px[o] > 250 && px[o + 1] > 250 && px[o + 2] > 250) brule++; for (let k = 0; k < 3; k++) c[k].push(px[o + k]); }
    if (!n || brule > n * .2) continue; const m = c.map((l) => { l.sort((a, b) => a - b); return l[(l.length * .6) | 0]; }), g = c[1]; if (Math.min(...m) < 45 || g[(n * .85) | 0] - g[(n * .3) | 0] > 40) continue; v.push({ x, y, l: m.map(Math.log) });
  }
  if (v.length < 2) return null; const teinte = (q) => [q.l[0] - q.l[1], q.l[2] - q.l[1]], t = [0, 1].map((k) => med(v.map((q) => teinte(q)[k]))), clair = med(v.map((q) => q.l[1]));
  v = v.filter((q) => teinte(q).every((a, k) => Math.abs(a - t[k]) < .16) && q.l[1] > clair - .7); if (v.length < 2) return null;
  /* une pente douce sur tout le plan, puis ce que chaque point garde de particulier autour de lui */
  const plan = (k) => { const m = [0, 0, 0].map((_, i) => v.reduce((s, q) => s + [q.x, q.y, q.l[k]][i], 0) / v.length); if (v.length < 4) return [m[2], 0, 0, m]; let a = .02, b = 0, c = .02, d = 0, e = 0; for (const q of v) { const x = q.x - m[0], y = q.y - m[1], z = q.l[k] - m[2]; a += x * x; b += x * y; c += y * y; d += x * z; e += y * z; } const D = a * c - b * b; return [m[2], (d * c - e * b) / D, (e * a - d * b) / D, m]; };
  const P = [0, 1, 2].map(plan), en = (k, x, y) => P[k][0] + P[k][1] * (x - P[k][3][0]) + P[k][2] * (y - P[k][3][1]), bas = [0, 1, 2].map((k) => Math.min(...v.map((q) => q.l[k])) - .15), haut = [0, 1, 2].map((k) => Math.max(...v.map((q) => q.l[k])) + .1); v.forEach((q) => { q.r = q.l.map((a, k) => a - en(k, q.x, q.y)); });
  return (x, y) => { const p = v.map((q) => Math.exp(-((q.x - x) ** 2 + (q.y - y) ** 2) / .045)), S = p.reduce((a, b) => a + b, .35); const c = [0, 1, 2].map((k) => Math.exp(Math.min(haut[k], Math.max(bas[k], en(k, x, y) + v.reduce((s, q, i) => s + q.r[k] * p[i], 0) / S)))), m = Math.max(c[0], c[1]); if (c[2] > m) c[2] = m + (c[2] - m) * .3; return c; }; /* le papier blanc contient un azurant : il est plus bleu que la lumière, et tout corriger jaunirait les encres */
}

/** Le papier redevient blanc partout, les encres gardent leur teinte. `papier(x, y)` : couleur du blanc en ce pixel du plan. Travaille sur place. */
export function blanchit(px, w, h, papier) {
  const n = 16, G = [0, 1, 2].map(() => new Float32Array((n + 1) * (n + 1))); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) papier(i * w / n, j * h / n).forEach((v, k) => { G[k][j * (n + 1) + i] = 1 / v; });
  const pas = Math.max(1, Math.round(Math.sqrt(w * h / 60000))), H = new Uint32Array(512); let total = 0;
  const gain = (k, x, y) => { const X = x * n / w, Y = y * n / h, i = X | 0, j = Y | 0, a = X - i, b = Y - j, o = j * (n + 1) + i, g = G[k]; return (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + n + 1] * (1 - a) + g[o + n + 2] * a) * b; };
  for (let y = 0; y < h; y += pas) for (let x = 0; x < w; x += pas) { const o = (y * w + x) * 4; H[Math.min(511, Math.max(px[o] * gain(0, x, y), px[o + 1] * gain(1, x, y), px[o + 2] * gain(2, x, y)) * 256 | 0)]++; total++; }
  let s = 0, noir = 0; while (noir < 90 && (s += H[noir]) < total * .004) noir++; const z = noir / 256 * .85, e = 1 / (.97 - z), T = new Uint8ClampedArray(1025); for (let i = 0; i <= 1024; i++) T[i] = Math.round(252 * (i / 1024) ** .82); /* les encres foncées s'éclaircissent, les noms restent lisibles */
  const ton = (q) => T[q <= 0 ? 0 : q >= 1 ? 1024 : (q * 1024) | 0];
  for (let y = 0, o = 0; y < h; y++) for (let i = 0; i < n; i++) {
    const x0 = Math.ceil(i * w / n), x1 = Math.min(w, Math.ceil((i + 1) * w / n)), g = [0, 1, 2].map((k) => gain(k, Math.min(x0, w - .001), y)), d = [0, 1, 2].map((k) => (gain(k, Math.min(w - .001, (i + .999) * w / n), y) - g[k]) / (w / n));
    for (let x = x0, t = 0; x < x1; x++, t++, o += 4) { let r = (px[o] * (g[0] + d[0] * t) - z) * e, v = (px[o + 1] * (g[1] + d[1] * t) - z) * e, b = (px[o + 2] * (g[2] + d[2] * t) - z) * e; const l = r * .3 + v * .59 + b * .11; r = l + (r - l) * 1.3; v = l + (v - l) * 1.3; b = l + (b - l) * 1.3; px[o] = ton(r); px[o + 1] = ton(v); px[o + 2] = ton(b); }
  }
}
