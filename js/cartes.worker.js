/** Cartes hors ligne : copie de la carte du monde les tuiles d'un pays ou d'une zone, dans un fichier de l'appareil, puis les relit. */
import brotli from '../lib/brotli.js';
import { enTete, listeBlocs, blocsUtiles, bandesBoite, bandesPays, Plan, Index } from './calc/paquet.js';

const erreur = (code) => Object.assign(new Error(code), { code }), attend = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dossier = async () => { try { return await (await navigator.storage.getDirectory()).getDirectoryHandle('cartes', { create: true }); } catch { throw erreur('stockage'); } };
const clair = (o) => brotli(o);

/* ---- source ---- */
let source, version, derniere;
async function prend(debut, taille, signal, attendue) {
  for (let e = 0; ; e++) {
    let r; try { r = await fetch(source, { headers: { Range: `bytes=${debut}-${debut + taille - 1}` }, signal, cache: 'no-store' }); if (r.status === 206) { const v = r.headers.get('etag') || r.headers.get('content-range')?.split('/')[1] || ''; if (attendue && v !== attendue) { blocs = null; throw erreur('version'); } derniere = v; const b = new Uint8Array(await r.arrayBuffer()); if (b.length !== taille) throw new Error('court'); return b; } } catch (x) { if (signal?.aborted || x.code) throw x; if (e >= 4 || !navigator.onLine) throw erreur('reseau'); }
    if (r && ![206, 429, 500, 502, 503, 504].includes(r.status)) throw erreur('refus'); if (e >= 6) throw erreur('reseau'); const a = +r?.headers.get('retry-after'); await attend(a ? Math.min(60, a) * 1000 : 700 * 2 ** e);
  }
}
let blocs; const tables = new Map();
async function ouvre(signal) { if (blocs && Date.now() - ouvre.quand < 6e5) return; const t = enTete(await prend(0, 66, signal)), v = derniere; if (t.comp !== 2) throw erreur('refus'); const l = listeBlocs(clair(await prend(...t.blocs, signal, v))); if (v !== version) tables.clear(); blocs = l; version = v; ouvre.quand = Date.now(); }
async function table(b, signal) { if (!tables.has(b.off)) { if (tables.size > 60) tables.clear(); tables.set(b.off, prend(...b.idx, signal, version).then(clair)); tables.get(b.off).catch(() => tables.delete(b.off)); } return tables.get(b.off); }
async function indexe(cible, signal, avance) {
  await ouvre(signal); const memo = new Map(), f = cible.forme ? bandesPays(cible.forme) : bandesBoite(cible.boite), bandes = (z) => { if (!memo.has(z)) memo.set(z, f(z)); return memo.get(z); };
  const l = blocsUtiles(blocs, bandes), p = new Plan(); let i = 0, n = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < l.length) { const b = l[i++]; p.ajoute(b, await table(b, signal), bandes); avance?.(++n / l.length); } })); return p.finit();
}

/* ---- demandes de la page ---- */
const arrets = new Map(), prets = new Map(), ouverts = new Map();
const actes = {
  async taille({ cible }, s) { await ouvre(s); const x = await indexe(cible, s); prets.set(JSON.stringify(cible), [x, version]); if (prets.size > 12) prets.delete(prets.keys().next().value); return { octets: x.octets }; },
  async telecharge({ id, cible, fait = 0, version: avant }, signal, dis) {
    const d = await dossier(); let x, v = avant;
    if (fait) try { x = Index.lit(await (await (await d.getFileHandle(id + '.idx')).getFile()).arrayBuffer()); } catch { fait = 0; }
    if (!x) { const k = JSON.stringify(cible), g = prets.get(k); if (g && g[1] === version) x = g[0]; else x = await indexe(cible, signal, (q) => dis({ prepare: q })); v = version; prets.delete(k); await ecrit(d, id + '.idx', new Uint8Array(await x.ecrit().arrayBuffer())); fait = 0; }
    const lots = x.lots(), f = await d.getFileHandle(id + '.dat', { create: true }); if (!f.createSyncAccessHandle) throw erreur('stockage'); const h = await f.createSyncAccessHandle();
    try {
      if (!fait) h.truncate(0); let i = fait, octets = x.dest[lots[fait]?.[0] ?? x.len.length], vu = 0, sauve = Date.now(); const finis = new Set(); let suite = fait; dis({ octets, total: x.octets, fait: suite, version: v });
      const travail = async () => { while (i < lots.length) { const n = i++, [a, b] = lots[n], o = await prend(x.src[a], x.src[b - 1] + x.len[b - 1] - x.src[a], signal, v); let q = o; if (o.length !== x.dest[b] - x.dest[a]) { q = new Uint8Array(x.dest[b] - x.dest[a]); for (let k = a; k < b; k++) q.set(o.subarray(x.src[k] - x.src[a], x.src[k] - x.src[a] + x.len[k]), x.dest[k] - x.dest[a]); }
        if (signal.aborted) throw erreur('stop'); if (h.write(q, { at: x.dest[a] }) !== q.length) throw erreur('plein'); octets += q.length; finis.add(n); while (finis.delete(suite)) suite++; const t = Date.now(); if (t - vu > 300) { vu = t; const m = { octets, total: x.octets }; if (t - sauve > 3000) { h.flush(); sauve = t; m.fait = suite; m.version = v; } dis(m); } } };
      const r = await Promise.allSettled([travail(), travail(), travail()]), ko = r.find((y) => y.status === 'rejected'); h.flush(); dis({ octets, total: x.octets, fait: suite, version: v }); if (ko) throw ko.reason;
    } catch (e) { if (e.name === 'QuotaExceededError') throw erreur('plein'); throw e; } finally { h.close(); }
    ouverts.delete(id); return { octets: x.octets, version: v };
  },
  async lis({ z, x, y, ids }) { for (const id of ids) { const o = await paquet(id).catch(() => null), t = o?.[0].trouve(z, x, y); if (!t) continue; if (!t[1]) return { data: new ArrayBuffer(0) }; const u = clair(new Uint8Array(await o[1].slice(t[0], t[0] + t[1]).arrayBuffer())); return { data: u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer }; } return {}; },
  async efface({ id }) { ouverts.delete(id); const d = await dossier(); for (const s of ['.dat', '.idx']) for (let e = 0; e < 5; e++) try { await d.removeEntry(id + s); break; } catch (x) { if (x.name === 'NotFoundError') break; await attend(200); } return {}; },
};
async function ecrit(d, nom, o) { const f = await d.getFileHandle(nom, { create: true }); if (!f.createSyncAccessHandle) throw erreur('stockage'); const h = await f.createSyncAccessHandle(); try { h.truncate(0); h.write(o, { at: 0 }); h.flush(); } catch (e) { throw e.name === 'QuotaExceededError' ? erreur('plein') : e; } finally { h.close(); } }
function paquet(id) { if (!ouverts.has(id)) { ouverts.set(id, (async () => { const d = await dossier(), x = Index.lit(await (await (await d.getFileHandle(id + '.idx')).getFile()).arrayBuffer()); return [x, await (await d.getFileHandle(id + '.dat')).getFile()]; })()); ouverts.get(id).catch(() => ouverts.delete(id)); } return ouverts.get(id); }

self.onmessage = async ({ data: m }) => {
  if (m.stop) return arrets.get(m.stop)?.abort(); if (m.source) source = m.source; const a = new AbortController(); if (m.id) arrets.set(m.id, a);
  try { const r = await actes[m.acte](m, a.signal, (p) => self.postMessage({ n: m.n, p })); self.postMessage({ n: m.n, r }, r.data ? [r.data] : []); }
  catch (e) { self.postMessage({ n: m.n, e: a.signal.aborted ? 'stop' : e.code || 'autre', m: String(e?.message || e) }); } finally { if (m.id && arrets.get(m.id) === a) arrets.delete(m.id); }
};
