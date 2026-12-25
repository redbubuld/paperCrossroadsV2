/**
 * Pose le trait lu par l'IA exactement sur la ligne imprimée.
 * L'IA donne le bon parcours à quelques millimètres près ; ici on retrouve la couleur du trait, puis on suit cette couleur de proche en proche.
 */
const LARGE = 7; /* demi-largeur, en pixels, où le trait est cherché d'abord */

function lab(px, o) { const f = (v) => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; }, r = f(px[o]), g = f(px[o + 1]), b = f(px[o + 2]), t = (v) => (v > .008856 ? Math.cbrt(v) : 7.787 * v + .1379), x = t((.4124 * r + .3576 * g + .1805 * b) / .9505), y = t(.2126 * r + .7152 * g + .0722 * b), z = t((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }

/** Un point tous les `pas` pixels le long d'une ligne. */
export function echantillonne(l, pas) { const o = [l[0]]; let r = pas; for (let i = 1; i < l.length; i++) { let [x, y] = l[i - 1]; const [X, Y] = l[i]; let d = Math.hypot(X - x, Y - y); while (d >= r) { const t = r / d; x += (X - x) * t; y += (Y - y) * t; o.push([x, y]); d -= r; r = pas; } r -= d; } o.push(l.at(-1)); return o; }

const BL = 12, BA = 26, bac = ([L, a, b]) => Math.min(BL - 1, Math.max(0, Math.round(L / 9))) * BA * BA + Math.min(BA - 1, Math.max(0, Math.round(a / 8) + 13)) * BA + Math.min(BA - 1, Math.max(0, Math.round(b / 8) + 13));
/** Pour chaque couleur : est-elle plus fréquente sous la ligne qu'un peu plus loin ? (0 = non, 1 = sûrement le trait). null si rien ne se détache. */
export function couleursTrait(px, w, h, lignes, large = LARGE) {
  const N = BL * BA * BA, pres = new Float32Array(N), loin = new Float32Array(N); let n1 = 0, n2 = 0; const ajoute = (m, x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return 0; m[bac(lab(px, (y * w + x) * 4))]++; return 1; };
  for (const l of lignes) { const s = echantillonne(l, 2); for (let i = 1; i < s.length - 1; i++) { const dx = s[i + 1][0] - s[i - 1][0], dy = s[i + 1][1] - s[i - 1][1], n = Math.hypot(dx, dy) || 1, ux = -dy / n, uy = dx / n; for (let d = -large; d <= large; d++) n1 += ajoute(pres, s[i][0] + ux * d, s[i][1] + uy * d); for (let d = large * 2; d <= large * 5; d++) for (const g of [-1, 1]) n2 += ajoute(loin, s[i][0] + ux * d * g, s[i][1] + uy * d * g); } }
  if (n1 < 200 || n2 < 100) return null; const etale = (m, n) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) if (m[i]) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const j = i + a * BA * BA + b * BA + c; if (j >= 0 && j < N) o[j] += m[i] / n * [.5, .25][Math.abs(a)] * [.5, .25][Math.abs(b)] * [.5, .25][Math.abs(c)]; } return o; };
  const f = etale(pres, n1), g = etale(loin, n2), q = new Float32Array(N), s = new Float32Array(N), ordre = []; let masse = 0, haut = 0;
  for (let i = 0; i < N; i++) { q[i] = Math.log((f[i] + 3e-4) / (g[i] + 3e-4)); if (pres[i] && q[i] > .35) ordre.push(i); } ordre.sort((a, b) => q[b] - q[a]);
  for (const i of ordre) { masse += pres[i] / n1; haut = q[i]; if (masse > .1) break; } if (masse < .02) return null; /* les couleurs les plus typiques du trait, sur un dixième de la bande */
  for (let i = 0; i < N; i++) s[i] = Math.min(1, Math.max(0, (q[i] - haut * .4) / (haut * .6)));
  return s;
}

/** Plus court chemin dans une petite fenêtre, où marcher sur la couleur du trait ne coûte presque rien. */
function suit(cout, w, h, a, b, marge) {
  const x0 = Math.max(0, Math.min(a[0], b[0]) - marge), x1 = Math.min(w - 1, Math.max(a[0], b[0]) + marge), y0 = Math.max(0, Math.min(a[1], b[1]) - marge), y1 = Math.min(h - 1, Math.max(a[1], b[1]) + marge), W = x1 - x0 + 1, H = y1 - y0 + 1, D = new Float32Array(W * H).fill(Infinity), V = new Int32Array(W * H).fill(-1), fin = (b[1] - y0) * W + b[0] - x0, dep = (a[1] - y0) * W + a[0] - x0;
  const seaux = []; const met = (i, d) => { const k = (d * 4) | 0; (seaux[k] ||= []).push(i); }; D[dep] = 0; met(dep, 0);
  for (let k = 0; k < seaux.length; k++) { const s = seaux[k]; if (!s) continue; for (let q = 0; q < s.length; q++) { const i = s[q]; if (((D[i] * 4) | 0) !== k) continue; if (i === fin) { const o = []; let c = 0; for (let j = i; j >= 0; j = V[j]) { const x = j % W + x0, y = ((j / W) | 0) + y0; o.push([x, y]); c += cout[y * w + x]; } return { l: o.reverse(), cout: c / o.length }; }
    const x = i % W, y = (i / W) | 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X, d = D[i] + cout[(Y + y0) * w + X + x0] * (dx && dy ? 1.414 : 1); if (d < D[j]) { D[j] = d; V[j] = i; met(j, d); } } } seaux[k] = null; }
  return null;
}

/** Lisse les marches d'escalier, puis retire les points inutiles. */
function simplifie(brut, tol = .8) {
  const l = echantillonne(brut, 1.5), s = l.map((p, i) => { if (!i || i === l.length - 1) return p; let x = 0, y = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(l.length - 1, i + 2); k++) { x += l[k][0]; y += l[k][1]; n++; } return [x / n, y / n]; }), g = new Uint8Array(s.length); g[0] = g[s.length - 1] = 1; const pile = [[0, s.length - 1]];
  while (pile.length) { const [a, b] = pile.pop(), dx = s[b][0] - s[a][0], dy = s[b][1] - s[a][1], n = Math.hypot(dx, dy); let m = tol, k = -1; for (let i = a + 1; i < b; i++) { const u = s[i][0] - s[a][0], v = s[i][1] - s[a][1], d = n ? Math.abs(u * dy - v * dx) / n : Math.hypot(u, v); if (d > m) { m = d; k = i; } } if (k > 0) { g[k] = 1; pile.push([a, k], [k, b]); } }
  return s.filter((_, i) => g[i]);
}

/** @param lignes lignes [[x,y]…] en pixels de l'image. @returns { lignes, part } ; part = portion vraiment retrouvée. null si la couleur ne se détache pas. */
function pose(px, w, h, lignes, large = LARGE) {
  const s0 = couleursTrait(px, w, h, lignes, large); if (!s0) return null; const cout = new Float32Array(w * h).fill(9), R = large * 4; /* seule la bande autour du trait est calculée */
  const vu = new Uint8Array(w * h); for (const l of lignes) for (const [X, Y] of echantillonne(l, R)) for (let y = Math.max(0, Math.round(Y) - 2 * R); y <= Math.min(h - 1, Math.round(Y) + 2 * R); y++) for (let x = Math.max(0, Math.round(X) - 2 * R); x <= Math.min(w - 1, Math.round(X) + 2 * R); x++) { const i = y * w + x; if (vu[i]) continue; vu[i] = 1; cout[i] = .12 + 2.4 * (1 - s0[bac(lab(px, i * 4))]); }
  let bon = 0, tout = 0; const sorties = lignes.map((l) => {
    const e = echantillonne(l, large * 4).map(([x, y]) => { let m = Infinity, r = [Math.min(w - 1, Math.max(0, Math.round(x))), Math.min(h - 1, Math.max(0, Math.round(y)))]; const o = r; let sur = false; for (let dy = -large * 2; dy <= large * 2; dy++) for (let dx = -large * 2; dx <= large * 2; dx++) { const X = o[0] + dx, Y = o[1] + dy, d = Math.hypot(dx, dy); if (d > large * 2 || X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue; const i = Y * w + X, s = (cout[i] * 2 + cout[i - 1] + cout[i + 1] + cout[i - w] + cout[i + w]) / 6 + d * .03; if (s < m) { m = s; r = [X, Y]; } } sur = m < .9; return { p: sur ? r : o, sur }; });
    const s = [e[0].p]; let i = 0; while (i < e.length - 1) { /* on relie les points sûrs ; un point douteux isolé est sauté */
      let j = i + 1; while (j < e.length - 1 && !e[j].sur && j - i < 3) j++; const a = e[i].p, b = e[j].p, D = Math.hypot(a[0] - b[0], a[1] - b[1]), r = D > 1 ? suit(cout, w, h, a, b, large * 3) : null, ok = r && r.cout < 1.1 && r.l.length < D * 2.6 + 12; tout += j - i; if (ok) { bon += j - i; s.push(...r.l.slice(1)); } else for (let k = i + 1; k <= j; k++) s.push(e[k].p); i = j; }
    return simplifie(s); });
  return { lignes: sorties, part: tout ? bon / tout : 0 };
}
/** Deux passages : le premier apprend la couleur au large, le second la précise le long de la ligne déjà recalée. */
export function poseTrait(px, w, h, lignes, large = 10) {
  let r = pose(px, w, h, lignes, large); if (!r) return null; for (let i = 0; i < 2; i++) { const n = pose(px, w, h, r.lignes, i ? 4 : 6); if (!n || n.part < r.part - .1) break; r = n; } return r;
}
