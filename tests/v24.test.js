import test from 'node:test';
import assert from 'node:assert/strict';
import { soleil } from '../js/calc/soleil.js';
import { utm, sexagesimal, decimal } from '../js/calc/coords.js';
import { effort, minutes, mesure, apprend } from '../js/calc/allure.js';
import { bornes, pointA, altitudeA, allerRetour, droit, montee, plusPres, avancement } from '../js/calc/trace.js';
import { summarize, haversine } from '../js/calc/gpx.js';
import { litTuile } from '../js/calc/mvt.js';

const min = (d, h) => Math.abs(d - Date.parse(h)) / 6e4;
test('soleil : Bruxelles en hiver et en été, Sydney, nuit polaire', () => {
  const h = soleil(4.35, 50.85, new Date('2026-12-25T12:00')), e = soleil(4.35, 50.85, new Date('2026-06-21T12:00'));
  assert.ok(min(h.lever, '2026-12-25T07:44Z') < 3 && min(h.coucher, '2026-12-25T15:41Z') < 3); assert.ok(min(e.lever, '2026-06-21T03:29Z') < 3 && min(e.coucher, '2026-06-21T20:00Z') < 3);
  assert.equal(soleil(18.95, 69.65, new Date('2026-12-25T12:00')), null); const s = soleil(151.2, -33.87, new Date('2026-12-25T12:00')); assert.ok(s.coucher - s.lever > 14 * 36e5);
});
test('coordonnées : UTM, degrés, décimal', () => {
  assert.equal(utm(2.294497, 48.858222), '31U 0448252 5411935'); /* tour Eiffel */
  assert.match(utm(151.2153, -33.8568), /^56H 033\d{4} 625\d{4}$/); assert.match(utm(5.32, 60.39), /^32V/); assert.equal(utm(0, 88), null);
  assert.equal(sexagesimal(4.5, 50.25), '50° 15′ 00.0″ N  4° 30′ 00.0″ E'); assert.match(sexagesimal(-4.99999999, -0.5), /^0° 30′ 00\.0″ S {2}5° 00′ 00\.0″ W$/); assert.equal(decimal(4.123456, 50.1), '50.10000, 4.12346');
});
const ligne = (n, alt = () => null) => summarize({ name: '', waypoints: [], segments: [Array.from({ length: n }, (_, i) => [4 + i * .001, 50, alt(i)])] });
test('bornes et point à une distance', () => {
  const g = ligne(60), b = bornes(g); assert.equal(b.length, Math.floor(g.distance / 1000)); b.forEach((q, i) => assert.ok(Math.abs(haversine([4, 50], [q.lon, q.lat]) - (i + 1) * 1000) < 1));
  assert.ok(Math.abs(haversine([4, 50], pointA(g, 1234)) - 1234) < 1); assert.deepEqual(pointA(g, 1e9).slice(0, 2), g.segments[0].at(-1).slice(0, 2)); assert.equal(bornes(ligne(1)).length, 0);
  const { d, le } = plusPres(g, 4.01, 50.001); assert.ok(Math.abs(d - 111) < 2); assert.equal(le, avancement(g, 4.01, 50.001));
});
test('altitude et pente du profil', () => { const pr = [[0, 100], [1000, 200], [2000, 100]]; const a = altitudeA(pr, 500); assert.equal(Math.round(a.alt), 150); assert.equal(Math.round(a.pente), 10); assert.equal(Math.round(altitudeA(pr, 1500).pente), -10); assert.equal(altitudeA(pr, 5000).alt, 100); });
test('rythme : la montée compte, il s’apprend, une voiture est ignorée', () => {
  const pr = [[0, 0], [1000, 100], [2000, 100]]; assert.equal(montee(pr, 0, 1000), 100); assert.equal(effort(pr, 0, 2000), 2800); assert.equal(effort(null, 0, 2000), 2000); assert.equal(Math.round(minutes(null, 0, 4500, 4.5)), 60);
  assert.equal(mesure(null, [0, 0], [36e5, 5000]), 5); assert.equal(mesure(null, [0, 0], [6e4, 5000]), 0); assert.equal(apprend('marche', 4.5, 5.5), 4.9); assert.equal(apprend('marche', 4.5, 60), 4.5);
});
test('aller-retour : même chemin, deux fois la longueur', () => { const p = [[4, 50], [4.01, 50], [4.01, 50.01]], t = { points: p.map((x) => [...x]), troncons: [droit(p[0], p[1]), droit(p[1], p[2])], pois: [] }; assert.ok(allerRetour(t)); assert.equal(t.points.length, 5); assert.equal(t.troncons.length, 4); assert.deepEqual(t.points[4], p[0]); assert.deepEqual(t.troncons[2].pts[0].slice(0, 2), p[2]); assert.equal(allerRetour({ points: [[1, 1]], troncons: [] }), false); });
test('tuile : les points sont rendus avec leurs propriétés seulement si on les demande', () => {
  const s = (x) => [...new TextEncoder().encode(x)], bloc = (n, c) => [n << 3 | 2, c.length, ...c], pt = bloc(2, [...bloc(2, [0, 0]), 3 << 3, 1, ...bloc(4, [9, 50, 34])]), couche = bloc(3, [...bloc(1, s('pois')), ...pt, ...bloc(3, s('amenity')), ...bloc(4, bloc(1, s('toilets'))), 5 << 3, 128, 32]);
  assert.equal(litTuile(new Uint8Array(couche), ['pois']).length, 0); const [o] = litTuile(new Uint8Array(couche), ['pois'], true); assert.equal(o.props.amenity, 'toilets'); assert.deepEqual(o.lignes, [[[25, 17]]]);
});

/* ---- 2.5 : lecture des noms et recherche de l'endroit ---- */
import { nomsUtiles, regions, confirme, pose, plat, ressemble } from '../js/calc/noms.js';
import { rectangles, decode, morceaux } from '../js/calc/lecture.js';
const lu = (texte, note = .95, x = 0, y = 0, h = 20) => ({ texte, note, x, y, h });
test('noms : les légendes, routes et nombres sont écartés', () => {
  const n = nomsUtiles([lu('RAVITO 3/4'), lu('42km'), lu('Forêt domàgiale'), lu('Bois de'), lu('Bon-Secours'), lu('de Stembruge'), lu('plotaroute.com'), lu('ALBANY QUADRANGLE'), lu('Mont Blanc'), lu('flou', .4)]).map((q) => q.q);
  assert.deepEqual(n.sort(), ['ALBANY', 'Bon-Secours', 'Mont Blanc', 'Stembruge']);
});
test('noms : un nom mal lu ressemble au vrai', () => { assert.ok(ressemble(plat('Stembruge'), plat('Stambruges')) > .75); assert.equal(plat('St-Ghislain'), plat('Saint-Ghislain')); assert.equal(ressemble('spa', 'chamonix'), 0); });
test('noms : la région qui réunit le plus de noms gagne, puis le plan est situé', () => {
  const T = { l: 3000, h: 2000 }, n = [['Bon-Secours', 600, 1500], ['Stembruge', 1500, 1400], ['Belœil', 1800, 700]].map(([q, x, y]) => ({ q, plat: plat(q), note: .9, x, y })), M = 10, U = 111320, k = Math.cos(50.5 * Math.PI / 180), vrai = ([x, y]) => ({ lon: 3.7 + (x - 1500) * M / U / k, lat: 50.52 - (y - 1000) * M / U });
  const l = [[{ nom: 'Bon-Secours', lon: 5.38, lat: 43.32 }, { nom: 'Bon-Secours', ...vrai([600, 1500]) }], [{ nom: 'Stambruges', ...vrai([1500, 1400]) }], []], r = regions(n, l);
  assert.equal(r[0].noms.length, 2); const c = confirme(r[0], n, [...l.flat(), { nom: 'Belœil', ...vrai([1800, 700]) }]); assert.equal(c.reconnus.length, 3); const p = pose(c.reconnus, T);
  assert.equal(p.ok, 3); assert.ok(Math.abs(p.lon - 3.7) < .003 && Math.abs(p.lat - 50.52) < .002, JSON.stringify(p)); assert.ok(Math.abs(p.largeur - 30000) < 900);
});
test('lecture : une ligne penchée est trouvée, les lettres se décodent', () => {
  const W = 200, H = 100, p = new Float32Array(W * H), a = .2; for (let u = -60; u <= 60; u += .5) for (let v = -5; v <= 5; v += .5) p[Math.round(50 + u * Math.sin(a) + v * Math.cos(a)) * W + Math.round(100 + u * Math.cos(a) - v * Math.sin(a))] = .9;
  const [r, ...z] = rectangles(p, W, H); assert.equal(z.length, 0); assert.ok(Math.abs(r.a - a) < .03 && Math.abs(r.x - 100) < 2 && r.l > 120 && r.l < 145);
  assert.equal(decode(Float32Array.from([0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), 5, 3, ['a', 'b']).texte, 'aab');
  const m = morceaux(2500, 1500, 960, 130); assert.ok(m.every(([x, y, l, h]) => x >= 0 && x + l <= 2500 && y + h <= 1500)); assert.ok(m.some(([x, y, l, h]) => x + l === 2500 && y + h === 1500));
});
