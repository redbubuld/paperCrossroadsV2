/** PDF fait à la main : chaque page est dessinée puis posée comme une image. Aucun outil à charger. */
import { creeCarte } from './carte.js';
import { typePoi } from './pois.js';
import { profil, avancement } from './calc/trace.js';
import { enBlob, toile, libere } from './images.js';
import { reglages } from './base.js';
import { T, distance, altitudeTxt } from './langues.js';

const MM = { A4: [210, 297], A3: [297, 420] }, M = 12, PX = 3.78; /* pixels d'écran par millimètre de papier */
const HAUT = 9, BAS = 10, RECOUVRE = 12; /* mm : titre, pied, et bande commune entre deux pages voisines */
export const MAX_PAGES = 24;
export const taillePage = (o) => { const [a, b] = MM[o.format]; return o.sens === 'paysage' ? [b, a] : [a, b]; };
const cadreCarte = (o) => { const [w, h] = taillePage(o); return [w - 2 * M, h - 2 * M - HAUT - BAS]; };

/* mètres au sol, autour de la latitude du milieu du tracé : assez juste pour un découpage de quelques dizaines de km */
const R = Math.PI / 180, RT = 6378137, mx = (lon) => lon * R * RT, my = (lat) => Math.asinh(Math.tan(lat * R)) * RT, lonDe = (x) => x / RT / R, latDe = (y) => Math.atan(Math.sinh(y / RT)) / R;
const milieu = (b) => Math.cos((b[1] + b[3]) / 2 * R);
/** Découpe le tracé en pages à l'échelle demandée : { lon, lat, boite } dans l'ordre du parcours. */
export function decoupe(p, o) {
  const k = milieu(p.gpx.bbox), [L, H] = cadreCarte(o), g = +o.echelle / 1000 / k, W = L * g, V = H * g, r = RECOUVRE * g, b = p.gpx.bbox, x0 = mx(b[0]), x1 = mx(b[2]), y0 = my(b[1]), y1 = my(b[3]);
  const n = (d, t) => Math.max(1, Math.ceil((d - r) / (t - r))), nx = n(x1 - x0 + 2 * r, W), ny = n(y1 - y0 + 2 * r, V), gx = (x0 + x1) / 2 - (nx * (W - r) + r) / 2, gy = (y0 + y1) / 2 - (ny * (V - r) + r) / 2, vues = new Map();
  if (nx * ny > 4000) return Array(nx * ny).fill(null);
  for (const l of p.gpx.segments) for (let q = 0; q < l.length; q++) { const a = l[Math.max(0, q - 1)], z = l[q], X0 = mx(a[0]), Y0 = my(a[1]), dx = mx(z[0]) - X0, dy = my(z[1]) - Y0, pas = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r / 2))); for (let s = 1; s <= pas; s++) { const i = Math.min(nx - 1, Math.max(0, Math.floor((X0 + dx * s / pas - gx - r / 2) / (W - r)))), j = Math.min(ny - 1, Math.max(0, Math.floor((Y0 + dy * s / pas - gy - r / 2) / (V - r)))); if (!vues.has(i + '/' + j)) vues.set(i + '/' + j, [i, j]); } }
  const l = [...vues.values()].map(([i, j]) => { const x = gx + i * (W - r), y = gy + j * (V - r); return { i, j, lon: lonDe(x + W / 2), lat: latDe(y + V / 2), boite: [lonDe(x), latDe(y), lonDe(x + W), latDe(y + V)] }; });
  l.forEach((q) => { const v = (a, c) => l.findIndex((z) => z.i === q.i + a && z.j === q.j + c) + 1; q.voisines = { g: v(-1, 0), d: v(1, 0), h: v(0, 1), b: v(0, -1) }; }); return l;
}
/** Zoom de la carte qui donne cette échelle sur le papier. */
export const zoomDe = (echelle, lat) => Math.log2(40075016.686 * Math.cos(lat * R) / 512 / (echelle / 1000 / PX));

const attendCarte = (C) => Promise.race([new Promise((ok) => { C.m.once('idle', ok); C.m.triggerRepaint(); }), new Promise((ok) => setTimeout(ok, 20000))]);
function horsEcran(L, H) { const b = document.createElement('div'); b.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.round(L * PX)}px;height:${Math.round(H * PX)}px`; document.body.append(b); return b; }
const optionsCarte = (L, k) => ({ clair: true, interactive: false, fadeDuration: 0, pixelRatio: Math.min(4, L * k / Math.round(L * PX)), canvasContextAttributes: { preserveDrawingBuffer: true } });

function feuillePapier(o, ppp) {
  const [w, h] = taillePage(o), k = ppp / 25.4, c = toile(w * k, h * k), g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1f'; g.textBaseline = 'alphabetic';
  const police = (t, gras = 500) => { g.font = `${gras} ${t}px "Plus Jakarta Sans", sans-serif`; }, coupe = (s, max) => { if (g.measureText(s).width <= max) return s; while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…'; };
  return { c, g, k, w, h, police, coupe };
}
/** Barre d'échelle et flèche du nord, dans le coin bas gauche de la carte. mpm : mètres au sol par millimètre de papier. */
function echelleEtNord({ g, police }, X, Y, mpm) {
  const u = reglages.miles ? 1609.344 : 1000, choix = [.05, .1, .2, .25, .5, 1, 2, 5, 10, 20, 50, 100, 200], v = choix.filter((q) => q * u / mpm <= 45).at(-1) || choix[0], L = v * u / mpm, t = reglages.miles ? `${v} mi` : v < 1 ? `${v * 1000} m` : `${v} km`;
  g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(X, Y - 9, L + 18, 9); g.fillStyle = '#1b1b1f'; g.fillRect(X + 10, Y - 3, L, 1); g.fillRect(X + 10, Y - 4.4, .4, 2.4); g.fillRect(X + 9.6 + L, Y - 4.4, .4, 2.4); police(3, 700); g.textAlign = 'center'; g.fillText(t, X + 10 + L / 2, Y - 4.6); g.beginPath(); g.moveTo(X + 4.5, Y - 8); g.lineTo(X + 6.6, Y - 3.6); g.lineTo(X + 4.5, Y - 4.7); g.lineTo(X + 2.4, Y - 3.6); g.closePath(); g.fill(); police(2.6, 800); g.fillText('N', X + 4.5, Y - 1); g.textAlign = 'left';
}
function pointsSur({ g, police }, C, l, haut, L, H) {
  for (const [i, q] of l.entries()) { const s = C.m.project([q.lon, q.lat]), X = M + s.x / PX, Y = haut + s.y / PX, t = typePoi(q); if (X < M || Y < haut || X > M + L || Y > haut + H) continue; g.fillStyle = t.couleur; g.beginPath(); g.arc(X, Y, 2.6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = .5; g.stroke(); g.fillStyle = '#fff'; police(3, 800); g.textAlign = 'center'; g.fillText(i + 1, X, Y + 1.1); g.textAlign = 'left'; }
}
const pied = ({ g, police, h, w }, t = '') => { police(2.9); g.fillStyle = '#5b5c55'; g.fillText('PaperCrossRoads · © OpenStreetMap contributors · VersaTiles', M, h - M); if (t) { g.textAlign = 'right'; g.fillText(t, w - M, h - M); g.textAlign = 'left'; } };
const prete = (C, p, o) => { C.trace(p.gpx.segments); C.bouts(p.gpx.segments); C.bornes(o.km ? p.gpx : null); };

/** Page d'ensemble : tout le tracé, le profil, les points. Avec une échelle, elle montre aussi le découpage. */
export async function dessinePage(p, o, ppp) {
  const F = feuillePapier(o, ppp), { c, g, k, w, h, police, coupe } = F, pages = +o.echelle ? decoupe(p, o) : [];
  const L = w - 2 * M; police(7, 800); g.fillText(coupe(p.nom, L), M, M + 6); police(3.8); g.fillText([distance(p.gpx.distance), p.gpx.ascent != null ? T('{h} de montée', { h: altitudeTxt(p.gpx.ascent) }) : ''].filter(Boolean).join(' · '), M, M + 12);
  const l = o.pois ? p.gpx.waypoints : [], cols = w > 250 ? 4 : 3, rangs = Math.min(o.format === 'A3' ? 10 : 6, Math.ceil(l.length / cols)), pr = o.profil && profil(p.gpx), haut = M + 17, piedY = h - M, hp = pr ? 24 : 0, hl = rangs * 6 + (rangs ? 3 : 0), H = piedY - 5 - hp - hl - haut, boite = horsEcran(L, H);
  try {
    const bb = pages.length && pages.length <= MAX_PAGES ? pages.reduce((a, q) => [Math.min(a[0], q.boite[0]), Math.min(a[1], q.boite[1]), Math.max(a[2], q.boite[2]), Math.max(a[3], q.boite[3])], [180, 90, -180, -90]) : p.gpx.bbox;
    const C = await creeCarte(boite, { b: bb, marge: pages.length ? 16 : 46, options: optionsCarte(L, k) });
    prete(C, p, o); await attendCarte(C); g.drawImage(C.m.getCanvas(), M, haut, L, H);
    g.save(); g.beginPath(); g.rect(M, haut, L, H); g.clip(); if (pages.length <= MAX_PAGES) pages.forEach((q, i) => { const a = C.m.project([q.boite[0], q.boite[3]]), z = C.m.project([q.boite[2], q.boite[1]]), X = M + a.x / PX, Y = haut + a.y / PX; g.strokeStyle = '#2456c9'; g.lineWidth = .5; g.strokeRect(X, Y, (z.x - a.x) / PX, (z.y - a.y) / PX); g.fillStyle = '#2456c9'; g.fillRect(X, Y, 7, 6); g.fillStyle = '#fff'; police(4, 800); g.textAlign = 'center'; g.fillText(i + 2, X + 3.5, Y + 4.4); g.textAlign = 'left'; }); g.restore();
    pointsSur(F, C, l, haut, L, H); const q = C.m.getCenter(); echelleEtNord(F, M, haut + H, 40075016.686 * Math.cos(q.lat * R) / 512 / 2 ** C.m.getZoom() * PX); g.strokeStyle = '#c9c9c0'; g.lineWidth = .25; g.strokeRect(M, haut, L, H); C.detruit();
  } finally { boite.remove(); }
  let y = haut + H + 4;
  if (pr) { const a = pr.map((q) => q[1]), mi = Math.min(...a), ma = Math.max(...a), d = pr.at(-1)[0] || 1, X = (v) => M + v / d * L, Y = (v) => y + 16 - (ma - mi ? (v - mi) / Math.max(20, ma - mi) : 0) * 13; g.beginPath(); pr.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); g.strokeStyle = '#e8710a'; g.lineWidth = .6; g.stroke(); g.lineTo(M + L, y + 17); g.lineTo(M, y + 17); g.closePath(); g.fillStyle = 'rgba(232,113,10,.18)'; g.fill(); g.fillStyle = '#5b5c55'; police(3); g.fillText(`${T('Altitude')} : ${altitudeTxt(mi)} – ${altitudeTxt(ma)}`, M, y + 20.5); y += hp; }
  l.slice(0, rangs * cols).forEach((q, i) => { const X = M + (i % cols) * L / cols, Y = y + 3 + Math.floor(i / cols) * 6, t = typePoi(q); g.fillStyle = t.couleur; police(3.4, 800); g.fillText(i + 1, X, Y); g.fillStyle = '#1b1b1f'; police(3.4); const km = distance(avancement(p.gpx, q.lon, q.lat)); g.fillText(coupe(`${q.name || t.nom} · ${km}`, L / cols - 8), X + 5.5, Y); });
  pied(F, pages.length ? `1/${pages.length + 1}` : ''); return c;
}
/** Pages à l'échelle exacte, une seule carte déplacée de page en page. `sur(toile, i)` reçoit chacune. */
async function pagesEchelle(p, o, ppp, pages, sur) {
  const [L, H] = cadreCarte(o), haut = M + HAUT, boite = horsEcran(L, H), z = zoomDe(+o.echelle, (p.gpx.bbox[1] + p.gpx.bbox[3]) / 2), nom = +o.echelle === 25000 ? '1:25 000' : '1:50 000';
  try {
    const C = await creeCarte(boite, { options: { ...optionsCarte(L, ppp / 25.4), center: [pages[0].lon, pages[0].lat], zoom: z } }); prete(C, p, o);
    for (const [i, q] of pages.entries()) {
      C.m.jumpTo({ center: [q.lon, q.lat], zoom: z }); await attendCarte(C); const F = feuillePapier(o, ppp), { c, g, w, police, coupe } = F; g.drawImage(C.m.getCanvas(), M, haut, L, H); if (o.pois) pointsSur(F, C, p.gpx.waypoints, haut, L, H); echelleEtNord(F, M, haut + H, +o.echelle / 1000); g.strokeStyle = '#8d8e86'; g.lineWidth = .25; g.strokeRect(M, haut, L, H);
      g.fillStyle = '#1b1b1f'; police(4.6, 800); g.fillText(coupe(p.nom, L - 70), M, M + 5); police(3.8, 700); g.textAlign = 'right'; g.fillText(`${nom} · ${i + 2}/${pages.length + 1}`, w - M, M + 5); g.textAlign = 'left';
      const v = q.voisines, etiq = (n, X, Y) => { if (!n) return; const t = T('page {n}', { n: n + 1 }); police(3, 800); const l = g.measureText(t).width + 3; g.fillStyle = '#2456c9'; g.fillRect(X - l / 2, Y - 2.4, l, 4.8); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(t, X, Y + 1.1); g.textAlign = 'left'; };
      etiq(v.h, M + L / 2, haut + 3); etiq(v.b, M + L / 2, haut + H - 3); etiq(v.g, M + 9, haut + H / 2); etiq(v.d, M + L - 9, haut + H / 2); pied(F, T('Imprimer à 100 %')); await sur(c, i); libere(c);
    } C.detruit();
  } finally { boite.remove(); }
}
export async function faisPdf(p, o, avance) {
  const pages = +o.echelle ? decoupe(p, o) : [], ppp = o.format === 'A3' ? 170 : 220, images = [], met = async (c) => { images.push({ l: c.width, h: c.height, b: new Uint8Array(await (await enBlob(c, 'image/jpeg', .9)).arrayBuffer()) }); if (pages.length) avance?.(images.length / (pages.length + 1)); };
  const c = await dessinePage(p, o, ppp); await met(c); libere(c); if (pages.length) await pagesEchelle(p, o, ppp, pages, met); return assemble(images, taillePage(o));
}
/** Écrit le fichier PDF : une image JPEG par page. */
export function assemble(images, mm) {
  const [w, h] = mm.map((v) => +(v * 72 / 25.4).toFixed(2)), e = new TextEncoder(), m = [], pos = []; let n = 0;
  const met = (b) => { const v = typeof b === 'string' ? e.encode(b) : b; m.push(v); n += v.length; }, obj = (s) => { pos.push(n); met(`${pos.length} 0 obj\n${s}`); }, dessin = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  met('%PDF-1.4\n'); obj('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>\nendobj\n'); obj(`<</Type/Pages/Kids[${images.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]/Count ${images.length}>>\nendobj\n`);
  images.forEach((q, i) => { const a = 3 + i * 3; obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${a + 1} 0 R>>>>/Contents ${a + 2} 0 R>>\nendobj\n`); obj(`<</Type/XObject/Subtype/Image/Width ${q.l}/Height ${q.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${q.b.length}>>\nstream\n`); met(q.b); met('\nendstream\nendobj\n'); obj(`<</Length ${dessin.length}>>\nstream\n${dessin}\nendstream\nendobj\n`); });
  const x = n, t = pos.length + 1; met(`xref\n0 ${t}\n0000000000 65535 f \n${pos.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${t}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`); return new Blob(m, { type: 'application/pdf' });
}
