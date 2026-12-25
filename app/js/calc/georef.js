/**
 * Géoréférencement : relation entre les pixels (x, y) de l'image redressée
 * et les coordonnées Web Mercator EPSG:3857 (X vers l'est, Y vers le nord, en mètres).
 *
 *   X = a·x + b·y + c
 *   Y = d·x + e·y + f
 *
 * - 2 repères  → similitude (translation + échelle + rotation), exactement déterminée.
 * - 3 repères  → similitude par moindres carrés (le 3e sert de contrôle d'erreur).
 * - ≥ 4 repères → affine par moindres carrés (corrige aussi un rapport largeur/hauteur
 *                 imparfait après redressement), sauf si les points sont presque alignés.
 */
const R = 6378137;
const DEG = Math.PI / 180;

export function lonLatToMerc(lon, lat) {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  return { x: R * lon * DEG, y: R * Math.log(Math.tan(Math.PI / 4 + (clamped * DEG) / 2)) };
}

export function mercToLonLat(x, y) {
  return { lon: x / R / DEG, lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / DEG };
}

export function applyMatrix(m, x, y) {
  return { x: m.a * x + m.b * y + m.c, y: m.d * x + m.e * y + m.f };
}

export function invertMatrix(m) {
  const det = m.a * m.e - m.b * m.d;
  if (Math.abs(det) < 1e-18) return null;
  const a = m.e / det, b = -m.b / det, d = -m.d / det, e = m.a / det;
  return { a, b, c: -(a * m.c + b * m.f), d, e, f: -(d * m.c + e * m.f) };
}

export function pixelToLonLat(m, x, y) {
  const p = applyMatrix(m, x, y);
  return mercToLonLat(p.x, p.y);
}

export function lonLatToPixel(inv, lon, lat) {
  const p = lonLatToMerc(lon, lat);
  return applyMatrix(inv, p.x, p.y);
}

/** Facteur d'échelle Mercator → mètres réels au sol à une latitude donnée. */
export const groundFactor = (lat) => Math.cos(lat * DEG);

/** Distance au sol approximative (m) entre deux positions proches. */
export function haversine(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG, dLon = (lon2 - lon1) * DEG;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008 * Math.asin(Math.sqrt(s));
}

function centered(points) {
  const n = points.length;
  const px = points.map((p) => p.pixel);
  const mc = points.map((p) => lonLatToMerc(p.gps.lon, p.gps.lat));
  const c = { x: 0, y: 0, X: 0, Y: 0 };
  for (let i = 0; i < n; i++) { c.x += px[i].x; c.y += px[i].y; c.X += mc[i].x; c.Y += mc[i].y; }
  c.x /= n; c.y /= n; c.X /= n; c.Y /= n;
  const P = px.map((p, i) => ({ x: p.x - c.x, y: p.y - c.y, X: mc[i].x - c.X, Y: mc[i].y - c.Y }));
  return { c, P };
}

/** Similitude avec inversion de l'axe Y (pixels vers le bas, Mercator vers le nord). */
function fitSimilarity(points) {
  const { c, P } = centered(points);
  let sxx = 0, sA = 0, sB = 0;
  for (const p of P) {
    sxx += p.x * p.x + p.y * p.y;
    sA += p.x * p.X - p.y * p.Y;
    sB += p.y * p.X + p.x * p.Y;
  }
  if (sxx < 1e-9) return null;
  const A = sA / sxx, B = sB / sxx;
  // X = A·x + B·y + C ; Y = B·x − A·y + F
  return { a: A, b: B, c: c.X - (A * c.x + B * c.y), d: B, e: -A, f: c.Y - (B * c.x - A * c.y) };
}

function fitAffine(points) {
  const { c, P } = centered(points);
  let sxx = 0, sxy = 0, syy = 0, sxX = 0, syX = 0, sxY = 0, syY = 0;
  for (const p of P) {
    sxx += p.x * p.x; sxy += p.x * p.y; syy += p.y * p.y;
    sxX += p.x * p.X; syX += p.y * p.X; sxY += p.x * p.Y; syY += p.y * p.Y;
  }
  const det = sxx * syy - sxy * sxy;
  // Points presque alignés : l'affine serait instable.
  if (det / (sxx * syy) < 0.02) return null;
  const a = (sxX * syy - syX * sxy) / det;
  const b = (syX * sxx - sxX * sxy) / det;
  const d = (sxY * syy - syY * sxy) / det;
  const e = (syY * sxx - sxY * sxy) / det;
  return { a, b, c: c.X - a * c.x - b * c.y, d, e, f: c.Y - d * c.x - e * c.y };
}

/**
 * Calcule la matrice de transformation pixels → Mercator.
 * @param {{pixel:{x,y}, gps:{lat,lon}}[]} points
 * @param {'auto'|'similarity'|'affine'} model
 */
export function fitTransform(points, model = 'auto') {
  if (points.length < 2) return null;
  let used = model === 'auto' ? (points.length >= 4 ? 'affine' : 'similarity') : model;
  if (used === 'affine' && points.length < 3) used = 'similarity';
  let matrix = used === 'affine' ? fitAffine(points) : fitSimilarity(points);
  if (!matrix && used === 'affine') { used = 'similarity'; matrix = fitSimilarity(points); }
  if (!matrix) return null;

  const residuals = points.map((p) => {
    const ll = pixelToLonLat(matrix, p.pixel.x, p.pixel.y);
    return haversine(ll.lat, ll.lon, p.gps.lat, p.gps.lon);
  });
  const dof = used === 'affine' ? 3 : 2; // nombre de points qui suffisent à fixer le modèle
  const redundant = points.length > dof;
  const rms = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / residuals.length);
  const det = matrix.a * matrix.e - matrix.b * matrix.d;
  const lat = points[0].gps.lat;
  return {
    matrix,
    model: used,
    residuals,
    rmsMeters: redundant ? rms : null,
    // mètres au sol par pixel de l'image
    metersPerPixel: Math.sqrt(Math.abs(det)) * groundFactor(lat),
    // det > 0 → image en miroir : repères probablement placés dans un ordre différent
    mirrored: det > 0,
  };
}

/** Coins de l'image [HG, HD, BD, BG] en [lon, lat] (ordre attendu par MapLibre ImageSource). */
export function imageCornersLonLat(m, width, height) {
  return [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
    const ll = pixelToLonLat(m, x, y);
    return [ll.lon, ll.lat];
  });
}

/** Cap carte (degrés) qui affiche l'image « à l'endroit » (son axe x horizontal à l'écran). */
export function planUpBearing(m) {
  return -Math.atan2(m.d, m.a) / DEG;
}

/** Taille (mètres Mercator) d'un pixel image : sert à calculer le zoom initial. */
export const mercPerPixel = (m) => Math.sqrt(Math.abs(m.a * m.e - m.b * m.d));
