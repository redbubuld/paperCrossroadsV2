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
