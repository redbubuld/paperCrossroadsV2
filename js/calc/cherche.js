/**
 * Retrouve un plan sur la carte sans savoir où il est exactement, ni à quelle échelle, ni s'il est un peu tourné.
 * Le plan réduit est comparé d'un coup à une carte plus large, pour chaque échelle et chaque angle (corrélation par transformée de Fourier).
 * Aucune IA. Le résultat n'est qu'une liste de propositions : c'est la comparaison fine, morceau par morceau, qui tranche.
 */
import { flou } from './recale.js';

/** Transformée de Fourier rapide sur place, côté puissance de 2. */
class Fourier {
  constructor(n) {
    this.n = n; this.c = Float32Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)); this.s = Float32Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n));
    this.r = new Uint16Array(n); const b = Math.log2(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < b; k++) if (i >> k & 1) v |= 1 << (b - 1 - k); this.r[i] = v; } this.a = new Float32Array(n); this.b = new Float32Array(n);
  }
  ligne(re, im, o, pas, sens) {
    const { n, r, c, s, a, b } = this; for (let i = 0; i < n; i++) { const k = o + r[i] * pas; a[i] = re[k]; b[i] = im[k]; }
    for (let t = 2; t <= n; t *= 2) { const d = t / 2, e = n / t; for (let i = 0; i < n; i += t) for (let j = 0, k = 0; j < d; j++, k += e) { const u = i + j, v = u + d, w = -sens * s[k], x = a[v] * c[k] - b[v] * w, y = a[v] * w + b[v] * c[k]; a[v] = a[u] - x; b[v] = b[u] - y; a[u] += x; b[u] += y; } }
    for (let i = 0, k = o; i < n; i++, k += pas) { re[k] = a[i]; im[k] = b[i]; }
  }
  /** sens 1 : directe, -1 : inverse (sans division). */
  image(re, im, sens = 1) { const n = this.n; for (let y = 0; y < n; y++) this.ligne(re, im, y * n, 1, sens); for (let x = 0; x < n; x++) this.ligne(re, im, x, n, sens); }
}

/** Réduit une couche par moyenne : la densité des routes reste juste. */
export function reduit(c, w, h, W, H) { const o = new Float32Array(W * H), n = new Float32Array(W * H); for (let y = 0; y < h; y++) { const Y = Math.min(H - 1, (y * H / h) | 0) * W; for (let x = 0; x < w; x++) { const i = Y + Math.min(W - 1, (x * W / w) | 0); o[i] += c[y * w + x]; n[i]++; } } for (let i = 0; i < o.length; i++) o[i] /= n[i] || 1; return o; }
/** Enlève ce qui varie lentement (ombre, papier jauni, plaine ou ville) et ramène tout à la même force. */
function net(c, w, h, r) { const b = flou(c, w, h, r), o = c.map((v, i) => v - b[i]); let s = 0; for (const v of o) s += v * v; s = Math.sqrt(s / o.length); return { c: s > 1e-6 ? o.map((v) => Math.max(-4, Math.min(4, v / s))) : o, force: s }; }

/**
 * @param plan { couches:[routes, bois, eau], w, h } plan réduit
 * @param cartes [{ couches, e }] cartes carrées de côté N (puissance de 2), centrées sur l'endroit supposé ; e = pixels de carte par pixel de plan à l'échelle de base
 * @param o { N, echelles, angles } ; échelle 1 = le plan occupe exactement w × h pixels de carte
 * @returns propositions { note, carte, echelle, angle, dx, dy } de la meilleure à la moins bonne ; dx, dy : centre du plan depuis le centre de la carte, en pixels de carte
 */
export function cherche(plan, cartes, { N, echelles, angles, garde = 6, flouP = 1 }) {
  const F = new Fourier(N), n2 = N * N, P = plan.couches.map((c) => net(flou(c, plan.w, plan.h, flouP), plan.w, plan.h, Math.round(plan.w / 7))), poids = [1, .9, .9], sorties = [];
  cartes.forEach((carte, ic) => {
    const M = carte.couches.map((c) => net(flou(c, N, N, flouP), N, N, Math.round(plan.w / 7))), K = M.map((q) => { const re = Float32Array.from(q.c), im = Float32Array.from(q.c, (v) => v * v); F.image(re, im); return { re, im, on: q.force > .8 }; });
    for (const echelle of echelles) for (const angle of angles) {
      const co = Math.cos(angle * Math.PI / 180) / echelle, si = Math.sin(angle * Math.PI / 180) / echelle, masque = new Float32Array(n2); let n = 0; const ou = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x - N / 2, Y = y - N / 2, u = Math.round(co * X + si * Y + plan.w / 2 - .5), v = Math.round(-si * X + co * Y + plan.h / 2 - .5); if (u >= 1 && v >= 1 && u < plan.w - 1 && v < plan.h - 1) { ou.push(y * N + x, v * plan.w + u); n++; masque[y * N + x] = 1; } }
      if (n < 400) continue; const mre = masque, mim = new Float32Array(n2); F.image(mre, mim); const total = new Float32Array(n2); let somme = 0;
      P.forEach((p, k) => {
        if (!K[k].on || p.force < (k ? .004 : .3)) return; let m = 0, m2 = 0; for (let i = 1; i < ou.length; i += 2) { const v = p.c[ou[i]]; m += v; m2 += v * v; } m /= n; const et = Math.sqrt(m2 / n - m * m); if (et < .15) return;
        const tr = new Float32Array(n2), ti = new Float32Array(n2); for (let i = 0; i < ou.length; i += 2) tr[ou[i]] = (p.c[ou[i + 1]] - m) / et; F.image(tr, ti);
        /* une transformée inverse donne à la fois la ressemblance (carte × plan) et l'énergie de la carte sous le plan */
        const { re, im } = K[k], ar = new Float32Array(n2), ai = new Float32Array(n2), br = new Float32Array(n2), bi = new Float32Array(n2);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const i = y * N + x, j = ((N - y) % N) * N + (N - x) % N, cr = (re[i] + re[j]) / 2, ci = (im[i] - im[j]) / 2, qr = (im[i] + im[j]) / 2, qi = (re[j] - re[i]) / 2; /* carte et carte² séparées */
          const xr = cr * tr[i] + ci * ti[i], xi = ci * tr[i] - cr * ti[i], yr = cr * mre[i] + ci * mim[i], yi = ci * mre[i] - cr * mim[i], zr = qr * mre[i] + qi * mim[i], zi = qi * mre[i] - qr * mim[i];
          ar[i] = xr - yi; ai[i] = xi + yr; br[i] = zr; bi[i] = zi;
        }
        F.image(ar, ai, -1); F.image(br, bi, -1); const w = poids[k] * Math.min(1, et); somme += w; for (let i = 0; i < n2; i++) { const v = br[i] / n2 / n - (ai[i] / n2 / n) ** 2; if (v > .05) total[i] += w * ar[i] / n2 / n / Math.sqrt(v); }
      });
      if (!somme) continue; const X0 = carte.portee ?? N / 2 - 1; let b = -9, bi = 0; for (let y = -X0; y <= X0; y++) for (let x = -X0; x <= X0; x++) { const i = ((y + N) % N) * N + (x + N) % N; if (total[i] > b) { b = total[i]; bi = [x, y]; } }
      sorties.push({ note: b / somme * Math.min(1, .6 + somme * .25), carte: ic, echelle, angle, dx: bi[0], dy: bi[1] });
    }
  });
  sorties.sort((a, b) => b.note - a.note); const l = []; for (const s of sorties) { if (l.length >= garde) break; if (!l.some((q) => q.carte === s.carte && Math.abs(Math.log(q.echelle / s.echelle)) < .08 && Math.abs(q.angle - s.angle) < 5 && Math.hypot(q.dx - s.dx, q.dy - s.dy) < 8)) l.push(s); } l.mediane = sorties[sorties.length >> 1]?.note; return l;
}
