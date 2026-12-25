/** PDF d'une page fait à la main : la page est dessinée puis posée comme une image. Aucun outil à charger. */
import { creeCarte } from './carte.js';
import { typePoi } from './pois.js';
import { profil, avancement } from './calc/trace.js';
import { enBlob, toile } from './images.js';
import { T, distance, altitudeTxt } from './langues.js';

const MM = { A4: [210, 297], A3: [297, 420] };
export const taillePage = (o) => { const [a, b] = MM[o.format]; return o.sens === 'paysage' ? [b, a] : [a, b]; };

export async function dessinePage(p, o, ppp) {
  const [w, h] = taillePage(o), k = ppp / 25.4, c = toile(w * k, h * k), g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1f'; g.textBaseline = 'alphabetic';
  const police = (t, gras = 500) => { g.font = `${gras} ${t}px "Plus Jakarta Sans", sans-serif`; }, coupe = (s, max) => { if (g.measureText(s).width <= max) return s; while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…'; };
  const M = 12, L = w - 2 * M; police(7, 800); g.fillText(coupe(p.nom, L), M, M + 6); police(3.8); g.fillText([distance(p.gpx.distance), p.gpx.ascent != null ? T('{h} de montée', { h: altitudeTxt(p.gpx.ascent) }) : ''].filter(Boolean).join(' · '), M, M + 12);
  const l = o.pois ? p.gpx.waypoints : [], cols = w > 250 ? 4 : 3, rangs = Math.min(o.format === 'A3' ? 10 : 6, Math.ceil(l.length / cols)), pr = o.profil && profil(p.gpx), haut = M + 17, piedY = h - M, hp = pr ? 24 : 0, hl = rangs * 6 + (rangs ? 3 : 0), H = piedY - 5 - hp - hl - haut;
  const boite = document.createElement('div'); boite.style.cssText = `position:fixed;left:-20000px;top:0;width:${Math.round(L * 3.78)}px;height:${Math.round(H * 3.78)}px`; document.body.append(boite);
  try {
    const C = await creeCarte(boite, { b: p.gpx.bbox, marge: 46, options: { clair: true, interactive: false, fadeDuration: 0, pixelRatio: Math.min(4, L * k / Math.round(L * 3.78)), canvasContextAttributes: { preserveDrawingBuffer: true } } });
    C.trace(p.gpx.segments); C.m.triggerRepaint(); await Promise.race([new Promise((ok) => C.m.once('idle', ok)), new Promise((ok) => setTimeout(ok, 20000))]);
    g.drawImage(C.m.getCanvas(), M, haut, L, H); g.strokeStyle = '#c9c9c0'; g.lineWidth = .25; g.strokeRect(M, haut, L, H);
    for (const [i, q] of l.entries()) { const s = C.m.project([q.lon, q.lat]), X = M + s.x / 3.78, Y = haut + s.y / 3.78, t = typePoi(q); if (X < M || Y < haut || X > M + L || Y > haut + H) continue; g.fillStyle = t.couleur; g.beginPath(); g.arc(X, Y, 2.6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = .5; g.stroke(); g.fillStyle = '#fff'; police(3, 800); g.textAlign = 'center'; g.fillText(i + 1, X, Y + 1.1); g.textAlign = 'left'; }
    C.detruit();
  } finally { boite.remove(); }
  let y = haut + H + 4;
  if (pr) { const a = pr.map((q) => q[1]), mi = Math.min(...a), ma = Math.max(...a), d = pr.at(-1)[0] || 1, X = (v) => M + v / d * L, Y = (v) => y + 16 - (ma - mi ? (v - mi) / Math.max(20, ma - mi) : 0) * 13; g.beginPath(); pr.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); g.strokeStyle = '#e8710a'; g.lineWidth = .6; g.stroke(); g.lineTo(M + L, y + 17); g.lineTo(M, y + 17); g.closePath(); g.fillStyle = 'rgba(232,113,10,.18)'; g.fill(); g.fillStyle = '#5b5c55'; police(3); g.fillText(`${T('Altitude')} : ${altitudeTxt(mi)} – ${altitudeTxt(ma)}`, M, y + 20.5); y += hp; }
  l.slice(0, rangs * cols).forEach((q, i) => { const X = M + (i % cols) * L / cols, Y = y + 3 + Math.floor(i / cols) * 6, t = typePoi(q); g.fillStyle = t.couleur; police(3.4, 800); g.fillText(i + 1, X, Y); g.fillStyle = '#1b1b1f'; police(3.4); const km = distance(avancement(p.gpx, q.lon, q.lat)); g.fillText(coupe(`${q.name || t.nom} · ${km}`, L / cols - 8), X + 5.5, Y); });
  police(2.9); g.fillStyle = '#5b5c55'; g.fillText('PaperCrossRoads · © OpenStreetMap contributors · OpenFreeMap', M, piedY); return c;
}
export async function faisPdf(p, o) {
  const c = await dessinePage(p, o, o.format === 'A3' ? 170 : 220), jpg = new Uint8Array(await (await enBlob(c, 'image/jpeg', .9)).arrayBuffer()), [w, h] = taillePage(o).map((v) => +(v * 72 / 25.4).toFixed(2)), e = new TextEncoder(), m = [], pos = []; let n = 0;
  const met = (b) => { const v = typeof b === 'string' ? e.encode(b) : b; m.push(v); n += v.length; }, obj = (s) => { pos.push(n); met(`${pos.length} 0 obj\n${s}`); }, dessin = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  met('%PDF-1.4\n'); obj('<</Type/Catalog/Pages 2 0 R>>\nendobj\n'); obj('<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n'); obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>\nendobj\n`);
  obj(`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); met(jpg); met('\nendstream\nendobj\n'); obj(`<</Length ${dessin.length}>>\nstream\n${dessin}\nendstream\nendobj\n`);
  const x = n; met(`xref\n0 6\n0000000000 65535 f \n${pos.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`); return new Blob(m, { type: 'application/pdf' });
}
