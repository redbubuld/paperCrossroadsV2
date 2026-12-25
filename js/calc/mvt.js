/** Lecteur minimal des tuiles vectorielles (format Mapbox Vector Tile) : seulement les couches demandées. */
const TXT = new TextDecoder();
class Lit {
  constructor(b, i = 0, fin = b.length) { this.b = b; this.i = i; this.fin = fin; }
  entier() { let r = 0, m = 1, o; do { o = this.b[this.i++]; r += (o & 127) * m; m *= 128; } while (o > 127); return r; }
  champs(f) { while (this.i < this.fin) { const t = this.entier(), k = t >> 3, g = t & 7; if (g === 2) { const n = this.entier(), d = this.i; f(k, new Lit(this.b, d, d + n)); this.i = d + n; } else if (g === 0) f(k, this.entier()); else { f(k, null); this.i += g === 5 ? 4 : 8; } } }
  suite() { const l = []; while (this.i < this.fin) l.push(this.entier()); return l; }
  texte() { return TXT.decode(this.b.subarray(this.i, this.fin)); }
}
const zz = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
function trace(c) {
  const l = []; let x = 0, y = 0, i = 0, r;
  while (i < c.length) { const t = c[i++], a = t & 7, n = t >> 3; if (a === 7) { r?.push(r[0]); continue; } for (let k = 0; k < n; k++) { x += zz(c[i++]); y += zz(c[i++]); if (a === 1) l.push(r = [[x, y]]); else r.push([x, y]); } }
  return l;
}
/** @returns {{couche, taille, kind, tunnel, genre, lignes}[]} ; genre 2 = ligne, 3 = surface. `points` : rend aussi les points (genre 1), avec toutes leurs propriétés dans `props`. */
export function litTuile(buffer, couches, points = false) {
  const sortie = []; new Lit(new Uint8Array(buffer)).champs((k, c) => {
    if (k !== 3) return; let nom = '', taille = 4096; const cles = [], vals = [], objets = [];
    c.champs((n, v) => { if (n === 1) nom = v.texte(); else if (n === 5) taille = v; else if (n === 3) cles.push(v.texte()); else if (n === 4) { let s = null; v.champs((t, w) => { s = t === 1 ? w.texte() : w; }); vals.push(s); } else if (n === 2) objets.push(v); });
    if (!couches.includes(nom)) return;
    for (const o of objets) { let genre = 0, tags = [], geo = []; o.champs((n, v) => { if (n === 3) genre = v; else if (n === 2) tags = v.suite(); else if (n === 4) geo = v.suite(); }); if (genre < 2 && !points) continue; const p = {}; for (let i = 0; i + 1 < tags.length; i += 2) p[cles[tags[i]]] = vals[tags[i + 1]]; sortie.push({ couche: nom, taille, kind: p.kind, tunnel: !!p.tunnel, genre, ...(points ? { props: p } : {}), lignes: trace(geo) }); }
  });
  return sortie;
}
