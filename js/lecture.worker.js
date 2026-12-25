/** Lit les noms imprimés sur un morceau de plan, hors de l'écran. Modèles PaddleOCR, calculés par ONNX Runtime. */
import * as ort from '../lib/ocr/ort.js';
import { lit, sensTexte } from './calc/lecture.js';
let outils;
async function ouvre({ wasm, det, rec }) {
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; const f = async (m) => { const s = await ort.InferenceSession.create(m), e = s.inputNames[0], o = s.outputNames[0]; return async (d, dims) => { const t = (await s.run({ [e]: new ort.Tensor('float32', d, dims) }))[o]; return { data: t.data, dims: t.dims }; }; };
  const a = await f(new Uint8Array(det)), rec_ = await f(new Uint8Array(rec)); return { det: async (d, dims) => (await a(d, dims)).data, rec: rec_ };
}
self.onmessage = async ({ data: { ouvre: o, image, sens } }) => { try { if (o) outils = await ouvre(o); const im = image && { data: new Uint8ClampedArray(image.data), width: image.width, height: image.height }; self.postMessage({ r: im ? await (sens ? sensTexte : lit)(im, outils) : true }); } catch (e) { self.postMessage({ e: String(e?.message || e) }); } };
