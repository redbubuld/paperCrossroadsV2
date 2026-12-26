import { solveLinear } from './linalg.js';

/**
 * Homographie 3×3 (h33 = 1) transformant 4 points src en 4 points dst.
 * Renvoie un tableau de 9 nombres (ligne par ligne) ou null si dégénérée.
 */
export function homographyFromPoints(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: X, y: Y } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
  }
  const h = solveLinear(A, b);
  return h ? [...h, 1] : null;
}

export function applyHomography(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
}

/**
 * Feuille gondolée : `courbe` donne pour chaque côté [haut, droite, bas, gauche] deux nombres [a, b], le bombement vers l'extérieur
 * 4t(1-t)(a + b(2t-1)) le long du côté, dans le sens des aiguilles, en part du plan. Un point du plan à plat (0 à 1) part vers sa place sur la feuille bombée.
 */
export const bombe = ([a, b], t) => 4 * t * (1 - t) * (a + b * (2 * t - 1));
export const plie = (c, u, v) => (c ? [u + u * bombe(c[1], v) - (1 - u) * bombe(c[3], 1 - v), v + v * bombe(c[2], 1 - u) - (1 - v) * bombe(c[0], u)] : [u, v]);
/** Et retour. */
export function deplie(c, x, y) { let u = x, v = y; if (c) for (let i = 0; i < 12; i++) { const [a, b] = plie(c, u, v); u += x - a; v += y - b; } return [u, v]; }

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Rapport largeur / hauteur réel d'un rectangle photographié en perspective
 * (Zhang & He, « Whiteboard scanning and image enhancement », 2007).
 * Hypothèses : point principal au centre de la photo, pixels carrés.
 * Renvoie null si la perspective est trop faible ou incohérente (photo recadrée…).
 */
export function estimateAspectRatio(quad, imageWidth, imageHeight) {
  const [tl, tr, br, bl] = quad;
  const u0 = imageWidth / 2, v0 = imageHeight / 2;
  const m1 = [tl.x, tl.y, 1], m2 = [tr.x, tr.y, 1], m3 = [bl.x, bl.y, 1], m4 = [br.x, br.y, 1];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = m2.map((v, i) => k2 * v - m1[i]);
  const n3 = m3.map((v, i) => k3 * v - m1[i]);
  const maxDim = Math.max(imageWidth, imageHeight);

  // Perspective quasi nulle : vue de face, le rapport se lit directement.
  const frontal = Math.abs(n2[2]) < 1e-6 || Math.abs(n3[2]) < 1e-6;
  let f2 = null;
  if (!frontal) {
    f2 = -((n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0)
      + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0)) / (n2[2] * n3[2]);
  }
  const plausible = f2 != null && f2 > 0 && Math.sqrt(f2) > 0.3 * maxDim && Math.sqrt(f2) < 6 * maxDim;
  let ratio2;
  if (plausible) {
    // (w/h)² = (n2ᵀ A⁻ᵀ A⁻¹ n2) / (n3ᵀ A⁻ᵀ A⁻¹ n3), avec A = [[f,0,u0],[0,f,v0],[0,0,1]]
    const q = (n) => {
      const x = (n[0] - u0 * n[2]) ** 2 / f2;
      const y = (n[1] - v0 * n[2]) ** 2 / f2;
      return x + y + n[2] * n[2];
    };
    ratio2 = q(n2) / q(n3);
  } else if (frontal || f2 == null || Math.abs(f2) > 36 * maxDim * maxDim) {
    ratio2 = (n2[0] ** 2 + n2[1] ** 2) / (n3[0] ** 2 + n3[1] ** 2);
  } else {
    return null;
  }
  const r = Math.sqrt(ratio2);
  return Number.isFinite(r) && r > 0.05 && r < 20 ? r : null;
}

/**
 * Taille du rectangle de sortie pour un quadrilatère [HG, HD, BD, BG].
 * Si les dimensions de la photo sont fournies, le rapport largeur/hauteur est retrouvé
 * par géométrie projective (sinon : plus grand des deux côtés opposés).
 * Le résultat est réduit à maxSide.
 */
export function rectifiedSize(quad, maxSide = 2500, photo = null) {
  const [tl, tr, br, bl] = quad;
  let w = Math.max(dist(tl, tr), dist(bl, br));
  let h = Math.max(dist(tl, bl), dist(tr, br));
  const ratio = photo ? estimateAspectRatio(quad, photo.width, photo.height) : null;
  if (ratio) {
    // conserve la résolution du plus grand côté mesuré
    if (w / h >= ratio) h = w / ratio;
    else w = h * ratio;
  }
  const s = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(1, Math.round(w * s));
  h = Math.max(1, Math.round(h * s));
  return { width: w, height: h };
}

/** Le quadrilatère est-il convexe et non croisé (même signe pour tous les produits vectoriels) ? */
export function isConvexQuad(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * Matrice qui projette chaque pixel du rectangle de sortie vers la photo source
 * (transformation inverse : on échantillonne la source pour chaque pixel de sortie).
 */
export function rectifyMatrix(quad, width, height) {
  const rect = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  return homographyFromPoints(rect, quad);
}
