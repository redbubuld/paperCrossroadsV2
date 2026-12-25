import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homographyFromPoints, applyHomography, rectifiedSize, isConvexQuad, rectifyMatrix } from '../js/calc/homography.js';
import {
  fitTransform, pixelToLonLat, lonLatToPixel, invertMatrix, lonLatToMerc, mercToLonLat, planUpBearing, haversine,
} from '../js/calc/georef.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('homographie : les 4 coins sont projetés exactement', () => {
  const quad = [{ x: 100, y: 150 }, { x: 1900, y: 130 }, { x: 1950, y: 1400 }, { x: 80, y: 1380 }];
  const { width, height } = rectifiedSize(quad);
  const H = rectifyMatrix(quad, width, height);
  const rect = [[0, 0], [width, 0], [width, height], [0, height]];
  rect.forEach(([u, v], i) => {
    const p = applyHomography(H, u, v);
    close(p.x, quad[i].x, 1e-6);
    close(p.y, quad[i].y, 1e-6);
  });
});

test('homographie : un point quelconque suit une vraie projection', () => {
  const src = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const dst = [{ x: 10, y: 10 }, { x: 30, y: 12 }, { x: 28, y: 40 }, { x: 8, y: 35 }];
  const H = homographyFromPoints(src, dst);
  // Le centre du carré tombe à l'intersection des diagonales du quadrilatère
  const c = applyHomography(H, 0.5, 0.5);
  const inter = (p1, p2, p3, p4) => {
    const d = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
    const a = p1.x * p2.y - p1.y * p2.x, b = p3.x * p4.y - p3.y * p4.x;
    return { x: (a * (p3.x - p4.x) - (p1.x - p2.x) * b) / d, y: (a * (p3.y - p4.y) - (p1.y - p2.y) * b) / d };
  };
  const i = inter(dst[0], dst[2], dst[1], dst[3]);
  close(c.x, i.x, 1e-9);
  close(c.y, i.y, 1e-9);
});

test('taille de sortie bornée à 2500 px', () => {
  const s = rectifiedSize([{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }]);
  assert.equal(s.width, 2500);
  assert.equal(s.height, 1500);
});

/** Photo simulée : rectangle 3D (largeur 1000, hauteur 700) incliné, projeté avec une focale f. */
function photograph({ rx = 0.5, ry = 0.25, rz = 0.1, dist = 2200, f = 1500, W = 2000, H = 1500 } = {}) {
  const pts = [[-500, -350], [500, -350], [500, 350], [-500, 350]];
  const rot = (p) => {
    let [x, y, z] = p;
    [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
    [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
    [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
    return [x, y, z + dist];
  };
  return pts.map(([x, y]) => {
    const [X, Y, Z] = rot([x, y, 0]);
    return { x: W / 2 + (f * X) / Z, y: H / 2 + (f * Y) / Z };
  });
}

test('rapport largeur/hauteur retrouvé malgré une forte perspective', () => {
  for (const pose of [{}, { rx: 0.9, ry: -0.3 }, { rx: -0.4, ry: 0.6, rz: -0.5, f: 1100 }]) {
    const quad = photograph(pose);
    const naive = rectifiedSize(quad);
    const s = rectifiedSize(quad, 2500, { width: 2000, height: 1500 });
    close(s.width / s.height, 1000 / 700, 0.01);
    assert.ok(Math.abs(naive.width / naive.height - 1000 / 700) > 0.02, 'la méthode naïve devrait être fausse ici');
  }
});

test('vue de face : rapport direct', () => {
  const quad = [{ x: 100, y: 100 }, { x: 1100, y: 100 }, { x: 1100, y: 800 }, { x: 100, y: 800 }];
  const s = rectifiedSize(quad, 2500, { width: 2000, height: 1500 });
  close(s.width / s.height, 1000 / 700, 0.01);
});

test('quadrilatère croisé détecté', () => {
  assert.ok(isConvexQuad([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]));
  assert.ok(!isConvexQuad([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }]));
});

test('Mercator aller-retour', () => {
  const p = lonLatToMerc(4.9641, 49.8512);
  const ll = mercToLonLat(p.x, p.y);
  close(ll.lon, 4.9641, 1e-9);
  close(ll.lat, 49.8512, 1e-9);
});

// Plan synthétique : nord en haut, 2 m/pixel, coin haut-gauche à Bouillon
function synthetic(rotationDeg = 0, mPerPx = 2) {
  const origin = lonLatToMerc(5.0, 49.8);
  const k = mPerPx / Math.cos((49.8 * Math.PI) / 180); // mètres sol → mètres Mercator
  const r = (rotationDeg * Math.PI) / 180;
  return (x, y) => {
    const X = origin.x + k * (Math.cos(r) * x + Math.sin(r) * y);
    const Y = origin.y + k * (Math.sin(r) * x - Math.cos(r) * y);
    const ll = mercToLonLat(X, Y);
    return { lat: ll.lat, lon: ll.lon };
  };
}

test('2 repères : similitude exacte, aller-retour pixel ↔ GPS', () => {
  const truth = synthetic(20);
  const pts = [{ x: 350, y: 420 }, { x: 1620, y: 1180 }].map((p, i) => ({ id: i + 1, pixel: p, gps: truth(p.x, p.y) }));
  const fit = fitTransform(pts);
  assert.equal(fit.model, 'similarity');
  assert.equal(fit.mirrored, false);
  close(fit.metersPerPixel, 2, 1e-3);
  const g = pixelToLonLat(fit.matrix, 1000, 700);
  const t = truth(1000, 700);
  assert.ok(haversine(g.lat, g.lon, t.lat, t.lon) < 0.01);
  const back = lonLatToPixel(invertMatrix(fit.matrix), t.lon, t.lat);
  close(back.x, 1000, 1e-4);
  close(back.y, 700, 1e-4);
  // le plan apparaît « à l'endroit » avec un cap de -20°
  close(planUpBearing(fit.matrix), -20, 1e-6);
});

test('4 repères bruités : affine, erreur estimée cohérente', () => {
  const truth = synthetic(-35, 1.5);
  const px = [{ x: 100, y: 100 }, { x: 2000, y: 150 }, { x: 1900, y: 1300 }, { x: 200, y: 1250 }, { x: 1000, y: 700 }];
  const noise = [[3, -2], [-2, 1], [1, 3], [-3, -1], [2, 2]];
  const pts = px.map((p, i) => ({ id: i + 1, pixel: p, gps: truth(p.x + noise[i][0], p.y + noise[i][1]) }));
  const fit = fitTransform(pts);
  assert.equal(fit.model, 'affine');
  assert.ok(fit.rmsMeters > 0.5 && fit.rmsMeters < 10, `rms=${fit.rmsMeters}`);
});

test('repères dans un ordre différent → image inversée détectée', () => {
  const truth = synthetic(0);
  const px = [{ x: 100, y: 100 }, { x: 1500, y: 200 }, { x: 800, y: 1200 }];
  const gps = [truth(100, 100), truth(800, 1200), truth(1500, 200)]; // 2 et 3 permutés
  const fit = fitTransform(px.map((p, i) => ({ id: i + 1, pixel: p, gps: gps[i] })), 'affine');
  assert.equal(fit.mirrored, true);
});

test('points alignés : repli sur la similitude', () => {
  const truth = synthetic(10);
  const px = [{ x: 0, y: 0 }, { x: 500, y: 500 }, { x: 1000, y: 1000 }, { x: 1500, y: 1501 }];
  const fit = fitTransform(px.map((p, i) => ({ id: i + 1, pixel: p, gps: truth(p.x, p.y) })), 'affine');
  assert.equal(fit.model, 'similarity');
});

/* ---- coins ---- */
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
