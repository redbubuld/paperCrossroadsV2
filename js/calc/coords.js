/** Écritures d'une position : décimale, degrés minutes secondes, UTM (le quadrillage des cartes papier). */
export const decimal = (lon, lat) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
const dms = (v, p, n) => { const t = Math.round(Math.abs(v) * 36000), d = Math.floor(t / 36000), m = Math.floor(t % 36000 / 600), s = (t % 600 / 10).toFixed(1); return `${d}° ${String(m).padStart(2, '0')}′ ${s.padStart(4, '0')}″ ${v < 0 ? n : p}`; };
export const sexagesimal = (lon, lat) => `${dms(lat, 'N', 'S')}  ${dms(lon, 'E', 'W')}`;
/** « 31U 0634512 5612345 », ou null près des pôles. */
export function utm(lon, lat) {
  if (lat < -80 || lat > 84) return null; let z = Math.min(60, Math.floor((lon + 180) / 6) + 1);
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32; else if (lat >= 72 && lon >= 0 && lon < 42) z = lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
  const R = Math.PI / 180, a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep = e2 / (1 - e2), p = lat * R, l = (lon - (z * 6 - 183)) * R, s = Math.sin(p), c = Math.cos(p), N = a / Math.sqrt(1 - e2 * s * s), T = Math.tan(p) ** 2, C = ep * c * c, A = l * c;
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  const E = 500000 + .9996 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120), n = .9996 * (M + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720)) + (lat < 0 ? 1e7 : 0);
  return `${z}${'CDEFGHJKLMNPQRSTUVWX'[Math.min(19, Math.floor((lat + 80) / 8))]} ${String(Math.round(E)).padStart(7, '0')} ${String(Math.round(n)).padStart(7, '0')}`;
}
