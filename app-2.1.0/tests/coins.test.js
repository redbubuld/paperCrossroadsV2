import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectQuad, orderCorners } from '../js/calc/cornerdetect.js';

// Générateur pseudo-aléatoire reproductible
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Photo synthétique : fond texturé (une ou deux couleurs), plan clair avec dessins dedans. */
function photo(w, h, quad, { bg = [[92, 70, 52]], seed = 7 } = {}) {
  const r = rng(seed);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      let c;
      if (inside(quad, x + 0.5, y + 0.5)) {
        c = [238, 232, 214];
        if (Math.sin(x / 7) * Math.cos(y / 9) > 0.6) c = [196, 222, 186]; // forêt
        if (Math.abs(Math.sin((x + y) / 23)) < 0.04) c = [150, 110, 80]; // courbe de niveau (proche du fond !)
        if (Math.abs(y - x * 0.4 - h * 0.3) < 1.5) c = [110, 170, 220]; // rivière
      } else {
        const base = bg[bg.length > 1 && x > w * 0.55 ? 1 : 0];
        const g = (y / h) * 18;
        c = base.map((v) => v + g);
      }
      const noise = (r() - 0.5) * 16;
      data[k] = c[0] + noise; data[k + 1] = c[1] + noise; data[k + 2] = c[2] + noise; data[k + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

const maxError = (found, truth) => Math.max(...found.map((p, i) => Math.hypot(p.x - truth[i][0], p.y - truth[i][1])));

test('détecte un plan en perspective sur une table', () => {
  const truth = [[62, 48], [318, 30], [344, 262], [40, 284]];
  const q = detectQuad(photo(400, 320, truth));
  assert.ok(q, 'aucun quadrilatère trouvé');
  assert.ok(maxError(q, truth) < 6, `erreur ${maxError(q, truth).toFixed(1)} px`);
});

test('fond de deux couleurs (table + sol)', () => {
  const truth = [[90, 70], [300, 60], [320, 250], [70, 240]];
  const q = detectQuad(photo(400, 320, truth, { bg: [[60, 60, 64], [120, 96, 70]], seed: 3 }));
  assert.ok(q);
  assert.ok(maxError(q, truth) < 6, `erreur ${maxError(q, truth).toFixed(1)} px`);
});

test('plan tourné d’environ 30°', () => {
  const c = [200, 160], a = Math.PI / 6;
  const truth = [[-120, -80], [120, -80], [120, 80], [-120, 80]].map(([x, y]) => [
    c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)]);
  const q = detectQuad(photo(400, 320, truth));
  assert.ok(q);
  // l'ordre « haut-gauche d'abord » peut décaler les indices pour un plan tourné : on compare les ensembles
  const err = Math.max(...truth.map(([x, y]) => Math.min(...q.map((p) => Math.hypot(p.x - x, p.y - y)))));
  assert.ok(err < 6, `erreur ${err.toFixed(1)} px`);
});

test('photo déjà recadrée sur le plan : pas de détection', () => {
  assert.equal(detectQuad(photo(400, 320, [[-5, -5], [405, -5], [405, 325], [-5, 325]])), null);
});

test('photo sans plan : pas de détection', () => {
  assert.equal(detectQuad(photo(400, 320, [[0, 0], [1, 0], [1, 1]])), null);
});

test('ordre des coins : haut-gauche, haut-droit, bas-droit, bas-gauche', () => {
  const o = orderCorners([[300, 250], [10, 20], [20, 260], [310, 15]]);
  assert.deepEqual(o, [[10, 20], [310, 15], [300, 250], [20, 260]]);
});
