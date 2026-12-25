/**
 * Détection automatique des 4 coins d'un plan papier sur une photo.
 *
 * Principe (sans OpenCV, ~30 ms sur un téléphone) :
 *  1. photo réduite à ~400 px et légèrement floutée ;
 *  2. le « fond » (table, sol, herbe…) est appris sur une bande au bord de la photo :
 *     plusieurs échantillons de couleur, pour accepter un fond non uniforme ;
 *  3. chaque pixel reçoit sa distance de couleur au fond le plus proche, seuillée par Otsu ;
 *  4. fermeture morphologique, puis plus grande zone connexe = le plan ;
 *  5. enveloppe convexe de cette zone, réduite au quadrilatère de plus grande aire ;
 *  6. contrôles : taille plausible, forme vraiment quadrilatère, sinon `null`.
 *
 * `detectQuad` travaille sur un objet { data, width, height } (format ImageData),
 * ce qui permet de la tester sous Node.
 */

const BORDER = 0.035; // largeur de la bande « fond » (fraction du petit côté)

export function detectQuad({ data, width: w, height: h }) {
  const n = w * h;
  if (w < 32 || h < 32) return null;

  // 1. couleurs floutées (boîte 3×3), en flottants
  const rgb = blur3(data, w, h);

  // 2. échantillons de fond le long du bord
  const band = Math.max(2, Math.round(Math.min(w, h) * BORDER));
  const samples = borderSamples(rgb, w, h, band, 48);
  // On écarte les échantillons qui ressemblent au centre de la photo :
  // si le plan touche un bord, ces échantillons-là sont du papier, pas du fond.
  const center = meanColor(rgb, w, Math.round(w * 0.4), Math.round(h * 0.4), Math.round(w * 0.6), Math.round(h * 0.6));
  const bg = samples.filter((s) => dist(s, center) > 18);
  if (bg.length < samples.length * 0.35) return null; // le plan occupe tout le cadre

  // 3. distance au fond le plus proche + seuil d'Otsu
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    let m = Infinity;
    for (const s of bg) {
      const dr = r - s[0], dg = g - s[1], db = b - s[2];
      const v = dr * dr + dg * dg + db * db;
      if (v < m) m = v;
    }
    d[i] = Math.sqrt(m);
  }
  const t = Math.max(22, otsu(d));
  let mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = d[i] > t ? 1 : 0;

  // 4. fermeture (comble les détails du plan proches de la couleur du fond), puis ouverture légère
  const r = Math.max(1, Math.round(Math.min(w, h) / 120));
  mask = erode(dilate(mask, w, h, r), w, h, r);
  mask = dilate(erode(mask, w, h, 1), w, h, 1);
  const comp = largestComponent(mask, w, h);
  if (!comp || comp.size < n * 0.12) return null;

  // 5. enveloppe convexe (extrémités de chaque ligne suffisent) puis quadrilatère
  const pts = [];
  for (let y = 0; y < h; y++) {
    const a = comp.left[y], b = comp.right[y];
    if (a <= b) { pts.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); }
  }
  const hull = convexHull(pts);
  if (hull.length < 4) return null;
  const quad = reduceToQuad(hull);

  // 6. contrôles
  const qa = polyArea(quad), ha = polyArea(hull);
  if (qa < n * 0.12 || qa > n * 0.97) return null; // trop petit, ou c'est toute la photo
  if (qa / ha < 0.88) return null; // la zone n'a pas une forme de quadrilatère
  if (!convex(quad)) return null;
  for (let i = 0; i < 4; i++) { // côtés trop courts = triangle déguisé
    const p = quad[i], q = quad[(i + 1) % 4];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.min(w, h) * 0.12) return null;
  }
  return orderCorners(quad).map(([x, y]) => ({ x, y }));
}

/** Détecte les coins sur une image (HTMLImageElement / ImageBitmap). Coordonnées en pixels de l'image. */
export function detectCorners(img, maxSide = 400) {
  const W = img.naturalWidth ?? img.width, H = img.naturalHeight ?? img.height;
  const s = Math.min(1, maxSide / Math.max(W, H));
  const w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  let quad = null;
  try {
    quad = detectQuad(ctx.getImageData(0, 0, w, h));
  } finally {
    canvas.width = canvas.height = 0;
  }
  if (!quad) return null;
  const kx = W / w, ky = H / h;
  return quad.map(({ x, y }) => ({
    x: Math.max(0, Math.min(W, x * kx)),
    y: Math.max(0, Math.min(H, y * ky)),
  }));
}

/* ---------------- outils ---------------- */

function blur3(data, w, h) {
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const k = (yy * w + xx) * 4;
          r += data[k]; g += data[k + 1]; b += data[k + 2]; c++;
        }
      }
      const o = (y * w + x) * 3;
      out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c;
    }
  }
  return out;
}

function meanColor(rgb, w, x0, y0, x1, y1) {
  let r = 0, g = 0, b = 0, c = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * w + x) * 3;
    r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2]; c++;
  }
  return [r / c, g / c, b / c];
}

/** `count` petites zones moyennées réparties sur le pourtour de la photo. */
function borderSamples(rgb, w, h, band, count) {
  const out = [];
  const per = 2 * (w + h);
  for (let i = 0; i < count; i++) {
    let p = (i + 0.5) / count * per, x, y;
    if (p < w) { x = p; y = 0; } else if ((p -= w) < h) { x = w - band; y = p; } else if ((p -= h) < w) { x = w - p; y = h - band; } else { x = 0; y = h - (p - w); }
    const x0 = Math.max(0, Math.min(w - band, Math.round(x))), y0 = Math.max(0, Math.min(h - band, Math.round(y)));
    out.push(meanColor(rgb, w, x0, y0, x0 + band, y0 + band));
  }
  return out;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function otsu(values) {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  if (max === 0) return 0;
  const bins = 256, hist = new Float64Array(bins), k = (bins - 1) / max;
  for (const v of values) hist[Math.round(v * k)]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, bestVar = -1;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) { bestVar = between; best = i; }
  }
  return best / k;
}

/** Dilatation / érosion carrées séparables (rayon r). */
function morph(mask, w, h, r, isDilate) {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pass = (src, dst, horizontal) => {
    const len = horizontal ? w : h, lines = horizontal ? h : w;
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < len; i++) {
        let v = isDilate ? 0 : 1;
        for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) {
          const s = src[horizontal ? l * w + j : j * w + l];
          if (isDilate ? s : !s) { v = isDilate ? 1 : 0; break; }
        }
        dst[horizontal ? l * w + i : i * w + l] = v;
      }
    }
  };
  pass(mask, tmp, true);
  pass(tmp, out, false);
  return out;
}
const dilate = (m, w, h, r) => morph(m, w, h, r, true);
const erode = (m, w, h, r) => morph(m, w, h, r, false);

/** Plus grande zone connexe (4-voisins) ; renvoie ses extrémités gauche/droite par ligne. */
function largestComponent(mask, w, h) {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let best = null, label = 0;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || labels[start]) continue;
    label++;
    let top = 0, size = 0;
    stack[top++] = start;
    labels[start] = label;
    const left = new Int32Array(h).fill(w), right = new Int32Array(h).fill(-1);
    while (top) {
      const i = stack[--top], x = i % w, y = (i - x) / w;
      size++;
      if (x < left[y]) left[y] = x;
      if (x > right[y]) right[y] = x;
      if (x > 0 && mask[i - 1] && !labels[i - 1]) { labels[i - 1] = label; stack[top++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !labels[i + 1]) { labels[i + 1] = label; stack[top++] = i + 1; }
      if (y > 0 && mask[i - w] && !labels[i - w]) { labels[i - w] = label; stack[top++] = i - w; }
      if (y < h - 1 && mask[i + w] && !labels[i + w]) { labels[i + w] = label; stack[top++] = i + w; }
    }
    if (!best || size > best.size) best = { size, left, right };
  }
  return best;
}

/** Enveloppe convexe (chaîne monotone d'Andrew), sens trigonométrique. */
export function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

export function polyArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/**
 * Réduit un polygone convexe à 4 sommets : on retire à chaque tour le sommet dont la suppression
 * fait perdre le moins d'aire, puis on améliore chaque sommet en le déplaçant sur l'enveloppe.
 */
export function reduceToQuad(hull) {
  let poly = hull.slice();
  const tri = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  while (poly.length > 4) {
    let bi = 0, bv = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const v = tri(poly[(i - 1 + poly.length) % poly.length], poly[i], poly[(i + 1) % poly.length]);
      if (v < bv) { bv = v; bi = i; }
    }
    poly.splice(bi, 1);
  }
  // Amélioration locale : chaque coin peut glisser vers n'importe quel point de l'enveloppe.
  let improved = true, guard = 0;
  while (improved && guard++ < 10) {
    improved = false;
    for (let k = 0; k < 4; k++) {
      let best = polyArea(poly), bestP = poly[k];
      for (const c of hull) {
        const cand = poly.slice();
        cand[k] = c;
        if (!convex(cand)) continue;
        const a = polyArea(cand);
        if (a > best + 1e-6) { best = a; bestP = c; }
      }
      if (bestP !== poly[k]) { poly[k] = bestP; improved = true; }
    }
  }
  return poly;
}

function convex(q) {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], c = q[(i + 2) % q.length];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) return false;
    if (!sign) sign = Math.sign(z);
    else if (Math.sign(z) !== sign) return false;
  }
  return true;
}

/** Ordre : haut-gauche, haut-droit, bas-droit, bas-gauche (sens horaire à l'écran). */
export function orderCorners(q) {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const sorted = [...q].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let start = 0;
  sorted.forEach((p, i) => { if (p[0] + p[1] < sorted[start][0] + sorted[start][1]) start = i; });
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]);
}
