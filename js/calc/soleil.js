/** Lever et coucher du soleil, sans réseau (formules de la NOAA, à une ou deux minutes près). */
const R = Math.PI / 180;
/** @returns {{lever: Date, coucher: Date}|null} null quand le soleil ne se lève ou ne se couche pas ce jour-là. */
export function soleil(lon, lat, jour = new Date()) {
  const midi = Date.UTC(jour.getFullYear(), jour.getMonth(), jour.getDate(), 12), calcule = (sens) => {
    let t = midi - lon * 240000; for (let i = 0; i < 3; i++) {
      const c = (t / 864e5 + 2440587.5 - 2451545) / 36525, l = (280.46646 + c * (36000.76983 + c * .0003032)) % 360, m = 357.52911 + c * (35999.05029 - .0001537 * c), e = .016708634 - c * .000042037;
      const q = Math.sin(m * R) * (1.914602 - c * .004817) + Math.sin(2 * m * R) * .019993 + Math.sin(3 * m * R) * .000289, o = l + q - .00569 - .00478 * Math.sin((125.04 - 1934.136 * c) * R), ob = 23.4392911 - .0130042 * c + .00256 * Math.cos((125.04 - 1934.136 * c) * R);
      const d = Math.asin(Math.sin(ob * R) * Math.sin(o * R)), y = Math.tan(ob * R / 2) ** 2, eq = 4 / R * (y * Math.sin(2 * l * R) - 2 * e * Math.sin(m * R) + 4 * e * y * Math.sin(m * R) * Math.cos(2 * l * R) - .5 * y * y * Math.sin(4 * l * R) - 1.25 * e * e * Math.sin(2 * m * R));
      const h = (Math.cos(90.833 * R) - Math.sin(lat * R) * Math.sin(d)) / (Math.cos(lat * R) * Math.cos(d)); if (h < -1 || h > 1) return null; t = midi - (lon * 4 + eq) * 6e4 + sens * Math.acos(h) / R * 24e4;
    } return new Date(t);
  }, lever = calcule(-1), coucher = calcule(1); return lever && coucher ? { lever, coucher } : null;
}
