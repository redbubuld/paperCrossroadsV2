import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progression, montee, profil, inverseGpx, inverseTrace } from '../js/calc/trace.js';
import { summarize } from '../js/calc/gpx.js';
import { compare, accorde, couchesCarte, resume } from '../js/calc/recale.js';

/* carré d'environ 1 km de côté : le départ est aussi l'arrivée */
const carre = summarize({ name: '', waypoints: [], segments: [[[4, 50, 100], [4.014, 50, 150], [4.014, 50.009, 150], [4, 50.009, 120], [4, 50, 100]]] });

test('boucle : au départ, tout le chemin reste à faire', () => {
  assert.ok(progression(carre, 4, 50, 0).fait < 5);
  assert.ok(carre.distance - progression(carre, 4.0001, 50.0001, carre.distance - 60).fait < 40);
});
test('aller-retour : la progression ne recule pas au retour', () => {
  const g = summarize({ name: '', waypoints: [], segments: [[[4, 50, null], [4.02, 50, null], [4, 50, null]]] }), demi = g.distance / 2; let fait = 0;
  for (const [lon, sens] of [[4.005, 1], [4.01, 1], [4.018, 1], [4.0199, 1], [4.015, -1], [4.008, -1], [4.001, -1]]) { fait = progression(g, lon, 50, fait).fait; assert.ok(sens > 0 ? fait <= demi + 1 : fait > demi, `${lon} : ${fait}`); }
});
test('montée restante et sens inverse', () => {
  const pr = profil(carre); assert.equal(montee(pr, 0), 50); assert.equal(montee(pr, 1100), 0);
  const i = inverseGpx(carre); assert.equal(Math.round(i.distance), Math.round(carre.distance)); assert.deepEqual(i.segments[0][1], [4, 50.009, 120]); assert.equal(i.ascent, 50);
  const t = inverseTrace({ points: [[1, 1], [2, 2], [3, 3]], troncons: [{ mode: 'droit', pts: [[1, 1], [2, 2]] }, { mode: 'garde', pts: [[2, 2], [3, 3]] }], pois: [] }); assert.deepEqual(t.troncons[0], { mode: 'garde', pts: [[3, 3], [2, 2]] });
});

const W = 700, H = 460;
test('le plan décalé est remis sur la carte, un plan étranger est refusé', () => {
  let g = 7; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647, segs = Array.from({ length: 60 }, () => [alea() * W, alea() * H, alea() * Math.PI, 60 + alea() * 160]);
  const dessin = (s, dx, dy) => { const c = new Uint8ClampedArray(W * H * 4); for (const [x, y, a, n] of s) for (let t = 0; t < n; t += .5) for (let e = -1; e <= 1; e++) { const X = Math.round(x + dx + Math.cos(a) * t - Math.sin(a) * e), Y = Math.round(y + dy + Math.sin(a) * t + Math.cos(a) * e); if (X >= 0 && Y >= 0 && X < W && Y < H) c[(Y * W + X) * 4] = 255; } return couchesCarte(c, W, H); };
  const f = { a: 10, b: 0, c: 400000, d: 0, e: -10, f: 6500000 }, r = accorde(compare(dessin(segs, 0, 0), dessin(segs, 9, -6), W, H, { R: 20, T: 60 }), f, 1, 5); assert.ok(r); assert.ok(Math.abs(r.matrix.c - f.c - 90) < 12 && Math.abs(r.matrix.f - f.f - 60) < 12, JSON.stringify(r.matrix)); assert.equal(resume(r, { l: W, h: H }).length, 8);
  const autre = Array.from({ length: 60 }, () => [alea() * W, alea() * H, alea() * Math.PI, 60 + alea() * 160]); assert.equal(accorde(compare(dessin(segs, 0, 0), dessin(autre, 0, 0), W, H, { R: 20, T: 60 }), f, 1, 5), null);
});
