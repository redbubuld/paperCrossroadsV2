import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affineCoins, corrige } from '../js/calc/bords.js';

const W = 640, H = 480, vrais = [{ x: 120, y: 90 }, { x: 530, y: 70 }, { x: 560, y: 400 }, { x: 95, y: 380 }];
const dedans = (x, y) => vrais.every((a, i) => { const b = vrais[(i + 1) % 4]; return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0; });
const photo = () => { const p = new Uint8ClampedArray(W * H * 4); for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const c = dedans(x, y) ? ((x >> 4) + (y >> 4) & 1 ? [120, 160, 90] : [170, 190, 130]) : [235, 233, 228]; p.set([...c, 255], o); } return p; };

test('des coins approximatifs retombent sur les vrais bords', () => {
  const flous = [{ x: 132, y: 78 }, { x: 518, y: 84 }, { x: 549, y: 388 }, { x: 108, y: 392 }];
  affineCoins(photo(), W, H, flous).forEach((c, i) => assert.ok(Math.hypot(c.x - vrais[i].x, c.y - vrais[i].y) < 5, `coin ${i} : ${c.x.toFixed(1)}, ${c.y.toFixed(1)}`));
});

test('sans bord visible, les coins ne bougent pas', () => {
  const p = new Uint8ClampedArray(W * H * 4).fill(180), c = vrais.map((v) => ({ ...v }));
  affineCoins(p, W, H, c).forEach((q, i) => assert.ok(Math.hypot(q.x - c[i].x, q.y - c[i].y) < 2));
});

test('une photo terne et jaunie retrouve un papier clair et neutre', () => {
  const p = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) p.set(i % 7 ? [190, 175, 140, 255] : [90, 70, 50, 255], i * 4);
  corrige(p, W, H); const [r, g, b] = p.slice(4, 7); assert.ok(Math.min(r, g, b) > 215, `${r},${g},${b}`); assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 25, `${r},${g},${b}`); assert.ok(p[0] < 90);
});
