/** Ouvre un plan reçu en PDF (topo-guide, brochure) : la page choisie devient une image. L'outil de lecture n'est chargé qu'à ce moment-là. */
import { toile, enBlob, libere } from './images.js';
const COTE = 3000;
let outil; const charge = () => (outil ??= import('../lib/pdfjs/pdf.js').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.js', import.meta.url).href; return m; }).catch((e) => { outil = null; throw Object.assign(e, { code: 'reseau' }); }));

export const estPdf = async (f) => new TextDecoder('latin1').decode(await f.slice(0, 1024).arrayBuffer()).includes('%PDF-');
/** @returns {{ pages: number, page(n, cote): Promise<Canvas>, ferme() }} */
export async function ouvrePdf(f) {
  const m = await charge(); let d, l; try { l = m.getDocument({ data: new Uint8Array(await f.arrayBuffer()), wasmUrl: new URL('../lib/pdfjs/wasm/', import.meta.url).href, isEvalSupported: false }); d = await l.promise; } catch (e) { throw Object.assign(e, { code: e.name === 'PasswordException' ? 'motdepasse' : 'pdf' }); }
  return { pages: d.numPages, ferme: () => l.destroy(), async page(n, cote = COTE) {
    const p = await d.getPage(n), v = p.getViewport({ scale: 1 }), k = cote / Math.max(v.width, v.height), w = p.getViewport({ scale: k }), c = toile(w.width, w.height); await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: w, background: '#fff' }).promise; p.cleanup(); return c; } };
}
/** La page en image, prête à suivre le même chemin qu'une photo. */
export async function pageEnImage(d, n, nom) { const c = await d.page(n), b = await enBlob(c, 'image/jpeg', .93); libere(c); return new File([b], nom.replace(/\.pdf$/i, '') + '.jpg', { type: 'image/jpeg' }); }
