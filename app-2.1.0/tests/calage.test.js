import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caler, precision, calerParLieux, coinsTournes, passages, traitSurCarte, arrondi } from '../js/calc/calage.js';
import { rectifiedSize } from '../js/calc/homography.js';
import { pixelToLonLat, haversine, lonLatToMerc, mercToLonLat } from '../js/calc/georef.js';

const coins = [{ x: 210, y: 190 }, { x: 1780, y: 260 }, { x: 1850, y: 1390 }, { x: 160, y: 1330 }];
const base = (quarts = 0) => { const p = { photo: { l: 2000, h: 1500 }, coins, quarts, points: [] }; const s = rectifiedSize(coinsTournes(coins, quarts), 2500, { width: 2000, height: 1500 }); p.taille = { l: s.width, h: s.height }; return p; };
/** Vérité : le plan redressé, 5 m par pixel, tourné de 12°. */
const verite = (x, y) => { const o = lonLatToMerc(3.8, 50.45), k = 5 / Math.cos(50.45 * Math.PI / 180), a = 12 * Math.PI / 180, g = mercToLonLat(o.x + k * (Math.cos(a) * x + Math.sin(a) * y), o.y + k * (Math.sin(a) * x - Math.cos(a) * y)); return { lon: g.lon, lat: g.lat }; };
const point = (plan, x, y, dx = 0, dy = 0) => ({ p: passages(plan).versPhoto([x, y]), gps: verite(x + dx, y + dy) });
const loin = (a, b) => haversine(a.lat, a.lon, b.lat, b.lon);

test('photo → plan → photo : aller-retour, dans les quatre sens', () => {
  for (const q of [0, 1, 2, 3]) { const t = passages(base(q)), p = t.versPhoto(t.versPlan([.4, .6])); assert.ok(Math.hypot(p[0] - .4, p[1] - .6) < 1e-9); }
});
test('tourner d’un quart à droite : le bas gauche devient le haut gauche', () => assert.deepEqual(coinsTournes([0, 1, 2, 3], 1), [3, 0, 1, 2]));
test('deux points suffisent à caler, sans précision connue', () => {
  const p = base(); p.points = [point(p, 200, 200), point(p, 1300, 900)]; const f = caler(p);
  assert.ok(loin(pixelToLonLat(f.matrix, 800, 300), verite(800, 300)) < 1); assert.equal(precision(p), null);
});
test('les points restent justes quand on tourne le plan ou corrige un coin', () => {
  const p = base(); p.points = [point(p, 200, 200), point(p, 1300, 900), point(p, 300, 1000)];
  const q = { ...base(1), points: p.points }; assert.ok(precision(q).metres < 40, String(precision(q).metres));
});
test('précision et point mal placé', () => {
  const p = base(); p.points = [point(p, 200, 200, 1, -2), point(p, 1400, 250, -2, 1), point(p, 1300, 950, 1, 1), point(p, 250, 900, 1, 2)];
  const a = precision(p); assert.ok(a.metres > 2 && a.metres < 40, String(a.metres)); assert.equal(a.faux, -1);
  p.points[2] = point(p, 1300, 950, 160, 90); const b = precision(p); assert.equal(b.faux, 2); assert.ok(b.mauvais);
});
test('calage par noms de lieux malgré des homonymes et une erreur', () => {
  const p = base(), l = [[200, 200], [1400, 250], [1300, 950], [250, 900], [800, 500]].map(([x, y], i) => ({ nom: 'L' + i, p: point(p, x, y).p, candidats: [{ lon: 5 + i, lat: 48 }, verite(x + 6, y - 5), { lon: 4.1, lat: 50.1 + i / 50 }] }));
  l.push({ nom: 'Faux', p: point(p, 600, 800).p, candidats: [verite(100, 100)] });
  const r = calerParLieux(l, p); assert.equal(r.length, 5); assert.ok(!r.some((x) => x.nom === 'Faux'));
  assert.ok(loin(pixelToLonLat(caler({ ...p, points: r }).matrix, 700, 700), verite(700, 700)) < 60);
  assert.deepEqual(calerParLieux(l.slice(0, 2), p), []);
});
test('le trait suit le calage', () => { const p = base(), t = passages(p); p.points = [point(p, 200, 200), point(p, 1300, 900)]; p.trait = [[t.versPhoto([500, 500]), t.versPhoto([600, 700])]]; const l = traitSurCarte(p); assert.ok(loin({ lon: l[0][1][0], lat: l[0][1][1] }, verite(600, 700)) < 1); });
test('arrondi lisible', () => assert.deepEqual([2, 13, 97, 104, 1234].map(arrondi), [5, 15, 95, 100, 1200]));
