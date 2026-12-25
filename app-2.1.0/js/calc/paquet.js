/** Découpe d'un pays ou d'une zone dans la carte du monde de VersaTiles (format « versatiles v02 »). Fonctions pures. */
export const ZMAX = 14, ZPAYS = 11, TROU = 32768, MORCEAU = 4 << 20;
const tx = (lon, z) => (lon + 180) / 360 * 2 ** z, ty = (lat, z) => { const r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };
export const cle = (z, x, y) => (4 ** z - 1) / 3 + y * 2 ** z + x;

/** Emprise carrée -> bandes par zoom : z => Map(ligne => [[x0,x1]…]). */
export function bandesBoite(b) {
  return (z) => { const n = 2 ** z - 1, k = (v) => Math.max(0, Math.min(n, Math.floor(v))), x0 = k(tx(b[0], z)), x1 = k(tx(b[2], z)), m = new Map(); for (let y = k(ty(b[3], z)); y <= k(ty(b[1], z)); y++) m.set(y, [[x0, x1]]); return m; };
}
/** Forme d'un pays (bandes au zoom 11, compressées) -> bandes par zoom. */
export function bandesPays(texte) {
  const s = atob(texte), o = Uint8Array.from(s, (c) => c.charCodeAt(0)), R = new Map(); let i = 0, y = 0; const lis = () => { let n = 0, k = 0; for (;;) { const b = o[i++]; n += (b & 127) * 2 ** k; if (b < 128) return n; k += 7; } };
  while (i < o.length) { y += lis(); const l = []; let x = 0; for (let c = lis(); c--;) { const a = x + lis(), b = a + lis(); l.push([a, b]); x = b; } R.set(y, l); }
  return (z) => { if (z === ZPAYS) return R; const m = new Map(), k = 2 ** Math.abs(z - ZPAYS);
    if (z > ZPAYS) { for (const [v, l] of R) { const g = l.map(([a, b]) => [a * k, b * k + k - 1]); for (let j = 0; j < k; j++) m.set(v * k + j, g); } return m; }
    for (const [v, l] of R) { const w = Math.floor(v / k); if (!m.has(w)) m.set(w, []); m.get(w).push(...l.map(([a, b]) => [Math.floor(a / k), Math.floor(b / k)])); }
    for (const [w, l] of m) { l.sort((a, b) => a[0] - b[0]); const u = [l[0].slice()]; for (const [a, b] of l) { const d = u.at(-1); if (a <= d[1] + 1) d[1] = Math.max(d[1], b); else u.push([a, b]); } m.set(w, u); } return m; };
}
export const compte = (bandes, z = ZMAX) => { let n = 0; for (const l of bandes(z).values()) for (const [a, b] of l) n += b - a + 1; return n; };
export const contient = (bandes, z, x, y) => (bandes(z).get(y) || []).some(([a, b]) => x >= a && x <= b);
export function boiteDe(bandes) { let [x0, y0, x1, y1] = [1e9, 1e9, 0, 0]; for (const [y, l] of bandes(ZPAYS)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); x0 = Math.min(x0, l[0][0]); x1 = Math.max(x1, l.at(-1)[1] + 1); } const n = 2 ** ZPAYS, la = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI; return [x0 / n * 360 - 180, la(y1), x1 / n * 360 - 180, la(y0)]; }

/* ---- lecture du format ---- */
export function enTete(o) { const d = new DataView(o.buffer, o.byteOffset, o.byteLength); if (new TextDecoder().decode(o.subarray(0, 14)) !== 'versatiles_v02') throw new Error('format'); return { comp: o[15], blocs: [Number(d.getBigUint64(50)), Number(d.getBigUint64(58))] }; }
export function listeBlocs(o) { const d = new DataView(o.buffer, o.byteOffset, o.byteLength), l = []; for (let i = 0; i + 33 <= o.length; i += 33) { const off = Number(d.getBigUint64(i + 13)), len = Number(d.getBigUint64(i + 21)); l.push({ z: o[i], x: d.getUint32(i + 1) * 256, y: d.getUint32(i + 5) * 256, x0: o[i + 9], y0: o[i + 10], x1: o[i + 11], y1: o[i + 12], off, idx: [off + len, d.getUint32(i + 29)] }); } return l; }
/** Blocs utiles pour ces bandes. */
export function blocsUtiles(blocs, bandes, zmax = ZMAX) { const o = []; for (let z = 0; z <= zmax; z++) { const m = bandes(z), bz = blocs.filter((b) => b.z === z); for (const b of bz) { let vu = false; for (let r = b.y0; r <= b.y1 && !vu; r++) vu = (m.get(b.y + r) || []).some(([a, c]) => c >= b.x + b.x0 && a <= b.x + b.x1); if (vu) o.push(b); } } return o; }

/** Construit l'index local : tuiles voulues -> morceaux à copier, sans doublon, rangés comme à la source. */
export class Plan {
  constructor() { this.t = []; }
  ajoute(b, table, bandes) { const d = new DataView(table.buffer, table.byteOffset, table.byteLength), m = bandes(b.z), W = b.x1 - b.x0 + 1, K = [], S = [], L = []; for (let r = b.y0; r <= b.y1; r++) for (const [a, c] of m.get(b.y + r) || []) for (let x = Math.max(a, b.x + b.x0); x <= Math.min(c, b.x + b.x1); x++) { const i = ((r - b.y0) * W + x - b.x - b.x0) * 12, len = d.getUint32(i + 8); K.push(cle(b.z, x, b.y + r)); S.push(len ? b.off + Number(d.getBigUint64(i)) : -1); L.push(len); } this.t.push([Float64Array.from(K), Float64Array.from(S), Uint32Array.from(L)]); }
  finit() {
    const n = this.t.reduce((s, x) => s + x[0].length, 0), K = new Float64Array(n), S = new Float64Array(n), L = new Uint32Array(n); let o = 0; for (const [a, b, c] of this.t) { K.set(a, o); S.set(b, o); L.set(c, o); o += a.length; } this.t = [];
    const ord = new Uint32Array(n).map((_, i) => i).sort((a, b) => S[a] - S[b] || L[a] - L[b]), ref = new Uint32Array(n), src = [], len = []; let av = -2; for (const i of ord) { if (S[i] < 0) { ref[i] = 0xffffffff; continue; } if (S[i] !== av) { av = S[i]; src.push(av); len.push(L[i]); } ref[i] = src.length - 1; }
    const ok = new Uint32Array(n).map((_, i) => i).sort((a, b) => K[a] - K[b]); return new Index(Float64Array.from(ok, (i) => K[i]), Uint32Array.from(ok, (i) => ref[i]), Float64Array.from(src), Uint32Array.from(len));
  }
}
export class Index {
  constructor(cles, ref, src, len) { Object.assign(this, { cles, ref, src, len }); this.dest = new Float64Array(len.length + 1); for (let i = 0; i < len.length; i++) this.dest[i + 1] = this.dest[i] + len[i]; }
  get octets() { return this.dest[this.len.length]; }
  /** [début, longueur] dans le fichier local ; null : tuile inconnue ; [0,0] : tuile vide. */
  trouve(z, x, y) { const k = cle(z, x, y); let a = 0, b = this.cles.length - 1; while (a <= b) { const m = (a + b) >> 1; if (this.cles[m] < k) a = m + 1; else if (this.cles[m] > k) b = m - 1; else { const r = this.ref[m]; return r === 0xffffffff ? [0, 0] : [this.dest[r], this.len[r]]; } } return null; }
  /** Demandes réseau : tuiles voisines regroupées. [de, à[ en numéros de morceaux. */
  lots() { const o = []; let a = 0; for (let i = 1; i <= this.len.length; i++) if (i === this.len.length || this.src[i] - (this.src[i - 1] + this.len[i - 1]) > TROU || this.src[i] + this.len[i] - this.src[a] > MORCEAU) { o.push([a, i]); a = i; } return o; }
  ecrit() { const e = new Uint32Array([1, this.cles.length, this.len.length, 0]); return new Blob([e, this.cles, this.src, this.ref, this.len]); }
  static lit(buf) { const e = new Uint32Array(buf, 0, 4), n = e[1], m = e[2]; let o = 16; const c = new Float64Array(buf, o, n); o += n * 8; const s = new Float64Array(buf, o, m); o += m * 8; const r = new Uint32Array(buf, o, n); o += n * 4; return new Index(c, r, s, new Uint32Array(buf, o, m)); }
}
