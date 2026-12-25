import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affineCoins, corrige, lumiere, blanchit } from '../js/calc/bords.js';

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

test('papier teinté et mal éclairé : blanc partout, l’encre garde sa couleur, un reflet et une encre pointés par erreur sont ignorés', () => {
  const p = new Uint8ClampedArray(W * H * 4), jour = (x, y) => { const f = 1 - .45 * x / W - .1 * y / H; return [225 * f, 205 * f, 240 * f]; };
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const l = jour(x, y), encre = (x >> 4) % 3 === 0 && y > 60 && y < H - 60 ? [.45, .75, .4] : [1, 1, 1]; p.set(x < 60 && y > 200 && y < 260 ? [255, 255, 255, 255] : [...l.map((v, k) => v * encre[k]), 255], o); }
  const b = [[.03, .05], [.5, .03], [.97, .05], [.97, .96], [.5, .97], [.03, .96], [.05, 230 / H], [(49 * 16 % W + 8) / W, .5]], f = lumiere(p, W, H, b); assert.ok(f);
  blanchit(p, W, H, (x, y) => f(x / W, y / H)); const en = (x, y) => [...p.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
  for (const [x, y] of [[120, 30], [W - 40, 30], [W >> 1, H - 30]]) { const c = en(x, y); assert.ok(Math.min(...c) > 225 && Math.max(...c) - Math.min(...c) < 14, `${x},${y} : ${c}`); }
  const v = en(9 * 16 + 8, H >> 1); assert.ok(v[1] > v[0] + 30 && v[1] > v[2] + 30, String(v));
});
test('trop peu de blanc sûr : rien n’est supposé', () => assert.equal(lumiere(new Uint8ClampedArray(W * H * 4).fill(255), W, H, [[.2, .2], [.8, .8], [.5, .5]]), null));
