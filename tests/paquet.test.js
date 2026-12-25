import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bandesBoite, bandesPays, compte, contient, Plan, Index, blocsUtiles } from '../js/calc/paquet.js';

const PAYS = JSON.parse(readFileSync(new URL('../js/pays.json', import.meta.url)));
const tuile = (lon, lat, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n)]; };

test('un pays contient ses villes et pas celles des voisins', () => {
  const be = bandesPays(PAYS.BE[1]);
  for (const v of [[4.35, 50.85], [5.57, 50.63], [2.92, 51.22]]) for (const z of [6, 11, 14]) assert.ok(contient(be, z, ...tuile(...v, z)), `${v} z${z}`);
  for (const v of [[2.35, 48.86], [6.96, 50.94]]) assert.ok(!contient(be, 14, ...tuile(...v, 14)), `${v}`);
});

test('chaque tuile a sa tuile parente', () => {
  const lu = bandesPays(PAYS.LU[1]);
  for (let z = 14; z > 0; z--) for (const [y, l] of lu(z)) for (const [a, b] of l) for (const x of [a, b]) assert.ok(contient(lu, z - 1, x >> 1, y >> 1));
  assert.ok(compte(lu) > compte(lu, 13) * 3);
});

/* un bloc de 2 x 2 tuiles : deux tuiles identiques partagent les mêmes octets, une est vide */
const bloc = { z: 14, x: 8192, y: 5376, x0: 0, y0: 0, x1: 1, y1: 1, off: 1000, idx: [0, 0] };
const plan = () => { const d = new DataView(new ArrayBuffer(48)); [[0, 10], [10, 20], [0, 10], [0, 0]].forEach(([o, l], i) => { d.setBigUint64(i * 12, BigInt(o)); d.setUint32(i * 12 + 8, l); }); const p = new Plan(); p.ajoute(bloc, new Uint8Array(d.buffer), () => new Map([[5376, [[8192, 8193]]], [5377, [[8192, 8193]]]])); return p.finit(); };

test('index : tuiles partagées, vides et absentes', () => {
  const i = plan(); assert.equal(i.octets, 30);
  assert.deepEqual(i.trouve(14, 8192, 5376), [0, 10]); assert.deepEqual(i.trouve(14, 8193, 5376), [10, 20]);
  assert.deepEqual(i.trouve(14, 8192, 5377), [0, 10]); assert.deepEqual(i.trouve(14, 8193, 5377), [0, 0]);
  assert.equal(i.trouve(14, 1, 1), null); assert.deepEqual(i.lots(), [[0, 2]]);
});

test('index : écrit puis relu à l’identique', async () => {
  const i = plan(), j = Index.lit(await i.ecrit().arrayBuffer());
  assert.equal(j.octets, 30); assert.deepEqual(j.trouve(14, 8193, 5376), [10, 20]); assert.deepEqual(j.trouve(14, 8193, 5377), [0, 0]);
});

test('seuls les blocs qui touchent la zone sont lus', () => {
  const loin = { ...bloc, x: 0, y: 0 }, b = bandesBoite([.01, 51.9, .02, 51.91]), [x, y] = tuile(.015, 51.905, 14), ici = { ...bloc, x: x & ~255, y: y & ~255, x1: 255, y1: 255 };
  assert.deepEqual(blocsUtiles([loin, ici], b), [ici]);
});
