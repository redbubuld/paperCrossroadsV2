/** Lecture des textes imprimés (modèles PaddleOCR) : trouve les lignes de texte, les redresse et les lit. Les calculs du modèle passent par `det` et `rec`, fournis par l'appelant. */

/** Lettres connues du modèle, dans son ordre. */
export const LETTRES = [..."!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz°´ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŉŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžſƀƁƂƃƄƅƆƇƈƉƊƋƌƍƎƏƐƑƒƓƔƕƖƗƘƙƚƛƜƝƞƟƠơƢƣƤƥƦƧƨƩƪƫƬƭƮƯưƱƲƳƴƵƶƷƸƹƺƻƼƽƾƿǀǁǂǃǄǅǆǇǈǉǊǋǌǍǎǏǐǑǒǓǔǕǖǗǘǙǚǛǜǝǞǟǠǡǢǣǤǥǦǧǨǩǪǫǬǭǮǯǰǱǲǳǴǵǶǷǸǹǺǻǼǽǾǿȀȁȂȃȄȅȆȇȈȉȊȋȌȍȎȏȐȑȒȓȔȕȖȗȘșȚțȜȝȞȟȠȡȢȣȤȥȦȧȨȩȪȫȬȭȮȯȰȱȲȳȴȵȶȷȸȹȺȻȼȽȾȿɀɁɂɃɄɅɆɇɈɉɊɋɌɍɎɏɐɑɒɓɔɕɖɗɘəɚɛɜɝɞɟɠɡɢɣɤɥɦɧɨɩɪɫɬɭɮɯɰɱɲɳɴɵɶɷɸɹɺɻɼɽɾɿʀʁʂʃʄʅʆʇʈʉʊʋʌʍʎʏʐʑʒʓʔʕʖʗʘʙʚʛʜʝʞʟʠʡʢʣʤʥʦʧʨʩʪʫʬʭʮʯΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψωϐϑϒϕϖϝϞϟϠϡϰϱϴϵẠồ–’ₒ "];

/** Entrée du modèle : bleu, vert, rouge, de -1 à 1, l'un après l'autre. */
function entree(im, W, H, largeur = W) { const n = largeur * H, o = new Float32Array(n * 3), d = im.data; if (largeur > W) o.fill(0); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = y * largeur + x; o[j] = d[i + 2] / 127.5 - 1; o[n + j] = d[i + 1] / 127.5 - 1; o[2 * n + j] = d[i] / 127.5 - 1; } return o; }

/** Taches de la carte de texte -> rectangles penchés { x, y, l, h, a } (centre, longueur, hauteur, angle). */
export function rectangles(p, W, H, { seuil = .3, sur = .5, marge = 1.6 } = {}) {
  const vu = new Uint8Array(W * H), pile = new Int32Array(W * H), o = [];
  for (let s = 0; s < W * H; s++) {
    if (vu[s] || p[s] <= seuil) continue; let n = 0, k = 0, sx = 0, sy = 0, sp = 0, xx = 0, yy = 0, xy = 0; pile[n++] = s; vu[s] = 1;
    while (k < n) { const i = pile[k++], x = i % W, y = (i - x) / W; sx += x; sy += y; sp += p[i]; xx += x * x; yy += y * y; xy += x * y; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !vu[j] && p[j] > seuil) { vu[j] = 1; pile[n++] = j; } } }
    if (n < 24 || sp / n < sur) continue; const mx = sx / n, my = sy / n, a = .5 * Math.atan2(2 * (xy / n - mx * my), xx / n - mx * mx - yy / n + my * my), c = Math.cos(a), t = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (k = 0; k < n; k++) { const x = pile[k] % W - mx, y = Math.floor(pile[k] / W) - my, u = x * c + y * t, v = y * c - x * t; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const l = u1 - u0 + 1, h = v1 - v0 + 1; if (h < 3) continue; const g = 2 * l * h * marge / (2 * (l + h)), u = (u0 + u1) / 2, v = (v0 + v1) / 2; o.push({ x: mx + u * c - v * t, y: my + u * t + v * c, l: l + g, h: h + g, a, note: sp / n });
  } return o;
}
/** Découpe un rectangle penché dans une image et l'amène à 48 points de haut. */
function decoupe(im, r) {
  const H = 48, W = Math.max(16, Math.min(960, Math.ceil(48 * r.l / r.h))), d = new Uint8ClampedArray(W * H * 4), c = Math.cos(r.a), s = Math.sin(r.a), S = im.data, w = im.width, h = im.height;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = ((x + .5) / W - .5) * r.l, v = ((y + .5) / H - .5) * r.h, X = Math.min(w - 1.001, Math.max(0, r.x + u * c - v * s)), Y = Math.min(h - 1.001, Math.max(0, r.y + u * s + v * c)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, i = (y0 * w + x0) * 4, j = (y * W + x) * 4; for (let k = 0; k < 3; k++) d[j + k] = (S[i + k] * (1 - fx) + S[i + 4 + k] * fx) * (1 - fy) + (S[i + w * 4 + k] * (1 - fx) + S[i + w * 4 + 4 + k] * fx) * fy; d[j + 3] = 255; }
  return { data: d, width: W, height: H };
}
/** Décodage : une lettre par tranche, sans les répétitions ni les blancs. */
export function decode(p, T, C, lettres) { let t = '', s = 0, n = 0, avant = 0; for (let i = 0; i < T; i++) { let k = 0, m = -1; for (let c = 0; c < C; c++) if (p[i * C + c] > m) { m = p[i * C + c]; k = c; } if (k && k !== avant) { t += lettres[k - 1]; s += m; n++; } avant = k; } return { texte: t.trim(), note: n ? s / n : 0 }; }

/** Lit des lignes déjà trouvées. `rec(f32, [n,3,48,W])` -> { data, dims }. */
export async function litLignes(im, lignes, rec, lettres = LETTRES) {
  const o = []; lignes = [...lignes].sort((a, b) => a.l / a.h - b.l / b.h); /* par lots de même longueur */
  for (let i = 0; i < lignes.length; i += 8) {
    const lot = lignes.slice(i, i + 8), im2 = lot.map((r) => decoupe(im, r)), L = Math.max(...im2.map((q) => q.width)), n = L * 48 * 3, f = new Float32Array(n * lot.length); im2.forEach((q, k) => f.set(entree(q, q.width, 48, L), k * n));
    const { data, dims: [, T, C] } = await rec(f, [lot.length, 3, 48, L]); lot.forEach((r, k) => { const q = decode(data.subarray(k * T * C, (k + 1) * T * C), T, C, lettres); if (q.texte.length > 1) o.push({ ...r, ...q }); });
  } return o;
}
const lisible = (r) => r.l > r.h * 1.3 && r.h > 7;
/**
 * Lit une image RGBA dont les côtés sont des multiples de 32. Les textes très penchés (rivières, courbes de niveau) sont laissés, et les plus petits quand il y en a trop.
 * `det(f32, [1,3,H,W])` -> Float32Array. Renvoie { texte, note, x, y, l, h, a }[].
 */
export async function lit(im, { det, rec, lettres, penche = 25 }) { const { width: W, height: H } = im; return litLignes(im, rectangles(await det(entree(im, W, H), [1, 3, H, W]), W, H).filter((r) => lisible(r) && Math.abs(r.a) < penche * Math.PI / 180).sort((a, b) => b.h - a.h).slice(0, 26), rec, lettres); }
/** Ce que disent les textes d'un morceau sur le sens du plan : un poids pour chacun des 0 à 3 quarts de tour vers la droite à lui donner. */
export async function sensTexte(im, { det, rec, lettres }) {
  const { width: W, height: H } = im, l = rectangles(await det(entree(im, W, H), [1, 3, H, W]), W, H).filter((r) => lisible(r) && r.l > r.h * 2).sort((a, b) => b.l * b.h - a.l * a.h).slice(0, 24); const v = [0, 0, 0, 0]; if (!l.length) return v;
  for (const q of await litLignes(im, l.flatMap((r) => [r, { ...r, a: r.a + Math.PI }]), rec, lettres)) { const s = Math.round(q.a / (Math.PI / 2)); if (Math.abs(q.a - s * Math.PI / 2) < .3 && q.texte.length > 2) v[((-s % 4) + 4) % 4] += Math.max(0, q.note - .5) * Math.min(12, q.texte.length); } return v;
}
/** Le sens que ces poids désignent, ou null si rien n'est sûr. */
export function tranche(v, { mini = 3, part = .65 } = {}) { const t = v.reduce((a, b) => a + b, 0), k = v.indexOf(Math.max(...v)); return t > mini && v[k] > t * part ? k : null; }
/** Morceaux qui couvrent l'image en se recouvrant un peu : [x, y, l, h]. */
export function morceaux(W, H, cote, bande) { const f = (T) => { if (T <= cote) return [0]; const n = Math.ceil((T - bande) / (cote - bande)); return Array.from({ length: n }, (_, i) => Math.round(i * (T - cote) / (n - 1))); }; return f(H).flatMap((y) => f(W).map((x) => [x, y, Math.min(cote, W), Math.min(cote, H)])); }
