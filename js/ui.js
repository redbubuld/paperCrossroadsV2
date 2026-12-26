/** Morceaux d'interface partagés par tous les écrans. */
import { T, distance } from './langues.js';
import { CONFIG } from '../config.js';
import { poseGarde } from './chemin.js';

export const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
export const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pc = () => innerWidth >= 900 && innerHeight >= 480;
export const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent);
export const enLigne = () => navigator.onLine;
export const V = '#17713a', O = '#b4500b', B = '#2456c9', P = '#5b3fc4', R = '#a3261e', E = '#0f6f75';

export const ic = (n, c = '') => `<span class="ms ${c}" aria-hidden="true">${n}</span>`;
const at = (o) => `${o.va ? `data-va="${o.va}"` : ''} ${o.fait ? `data-fait="${o.fait}"` : ''} ${o.id ? `id="${o.id}"` : ''}`;
export const btn = (l, o = {}) => `<button type="button" class="btn ${o.k || ''}" ${at(o)} ${o.non ? 'disabled' : ''}>${o.i ? ic(o.i, o.or ? 'or' : '') : ''}<span>${l}</span></button>`;
export const rond = (n, l, o = {}) => `<button type="button" class="rond ${o.k || ''}" aria-label="${esc(l)}" title="${esc(l)}" ${at(o)} ${o.non ? 'disabled' : ''}>${ic(n, o.f ? 'f' : '')}</button>`;
export const tete = (l, o = {}) => `<div class="tete ${o.k || ''}">${o.ret ? rond('arrow_back', T('Retour'), { fait: 'retour:' + o.ret }) : ''}<h1>${l}</h1>${o.dr || ''}</div>`;
export const past = (n, c, k = '') => `<span class="past ${k}" style="--c:${c}">${ic(n, 'f')}</span>`;
export const inter = (on, l, fait) => `<button type="button" class="inter ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${esc(l)}" data-fait="bascule:${fait}"></button>`;
export const lig = (i, c, a, b, dr = '', o = {}) => { const e = o.va || o.fait ? 'button' : 'div'; return `<${e} class="lig" ${at(o)}>${i ? past(i, c) : ''}<span class="t"><b>${a}</b>${b ? `<small>${b}</small>` : ''}</span>${dr || (e === 'button' ? ic('chevron_right') : '')}</${e}>`; };
export const avis = (i, txt, k = '', dr = '') => `<div class="avis ${k}">${ic(i)}<span class="grow">${txt}</span>${dr}</div>`;
export const LOGO = '<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><use href="#logo"/></svg>';
export const MOTIF = '<svg class="motif" viewBox="0 0 300 260" aria-hidden="true"><use href="#courbes"/></svg>';
export const OSM = '<a class="osmc" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
export const lienMail = () => `<a href="mailto:${CONFIG.contact}">${CONFIG.contact}</a>`;
export const tourne = '<span class="tourne"></span>';
export const vide = (i, c, h, p, b = '') => `<div class="vide">${past(i, c, 'g')}<h2>${h}</h2>${p ? `<p>${p}</p>` : ''}${b}</div>`;

/** Messages d'erreur lisibles. */
export const dit = (e) => ({
  reseau: T('Pas de réseau pour l’instant. Réessayez plus tard.'), lent: T('La réponse a trop tardé. Réessayez.'), quota: T('Le quota gratuit du jour est atteint. Réessayez demain.'), presse: T('Trop de demandes d’un coup. Réessayez dans une minute.'), cle: T('Google refuse cette clé. Vérifiez qu’elle est copiée en entier.'),
  ia: T('L’IA de Google ne répond pas. Réessayez dans un moment.'), lecture: T('L’IA n’a pas su lire cette photo.'), chemin: T('Aucun chemin trouvé entre ces deux points.'), photo: T('Cette image ne s’ouvre pas. Essayez en JPEG ou PNG.'), plein: T('L’appareil n’a plus de place.'), pdf: T('Ce PDF ne s’ouvre pas.'), motdepasse: T('Ce PDF est protégé par un mot de passe.'), grand: T('Zone trop grande. Rapprochez la carte.'), refus: T('Le service ne répond pas. Réessayez plus tard.'),
}[e?.code] || T('Quelque chose n’a pas marché. Réessayez.'));

let tt;
export function toast(m, action) {
  $('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.append(m);
  if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = () => { d.remove(); action[1](); }; d.append(b); }
  document.body.append(d); clearTimeout(tt); tt = setTimeout(() => d.remove(), action ? 6000 : Math.max(2600, m.length * 65));
}
const dessus = () => $('#dessus'); let rendFocus = null;
export function ferme() { const d = dessus(); if (!d.firstChild) return; d.replaceChildren(); d.className = ''; $('#ecran').inert = false; rendFocus?.isConnected && rendFocus.focus({ preventScroll: true }); rendFocus = null; }
export function feuille(html, titre = '') {
  const d = dessus(); if (!d.firstChild) { rendFocus = document.activeElement; poseGarde(); } d.className = 'on'; $('#ecran').inert = true;
  d.innerHTML = `<button type="button" class="voile" data-fait="ferme" aria-label="${T('Fermer')}" tabindex="-1"></button><div class="feuille" role="dialog" aria-modal="true" aria-label="${esc(titre)}" tabindex="-1"><i class="poignee" aria-hidden="true"></i>${titre ? `<h2>${esc(titre)}</h2>` : ''}${html}</div>`; ($('[autofocus]', d) || $('.feuille', d)).focus({ preventScroll: true }); return $('.feuille', d);
}
/** Écran d'attente pendant un travail sur l'appareil. `f` reçoit de quoi afficher l'avancement (0 à 1). */
/** Voile d'attente. `f(avance, signal)` : avance(part, autre texte). Avec `stop`, un bouton permet d'arrêter : `occupe` lève alors une erreur de code 'annule'. */
export async function occupe(texte, f, { stop } = {}) {
  const d = document.createElement('div'), a = new AbortController(); d.className = 'occupe'; d.setAttribute('role', 'status'); d.innerHTML = `${tourne}<b>${esc(texte)}</b>${stop ? btn(stop, { k: 'clair', id: 'arrete' }) : ''}`; document.body.append(d); let fin; const arret = new Promise((_, ko) => { fin = ko; });
  if (stop) $('#arrete', d).onclick = () => { const e = Object.assign(new Error('annule'), { code: 'annule' }); a.abort(e); fin(e); };
  try { await new Promise((ok) => setTimeout(ok, 30)); return await Promise.race([f((p, t = texte) => { a.signal.throwIfAborted(); $('b', d).textContent = p > 0 ? `${t} ${Math.round(p * 100)} %` : t; }, a.signal), arret]); } finally { d.remove(); }
}

/** Ouvre le choix de fichier. `photo` : ouvre directement l'appareil photo du téléphone. */
export function choisitFichier(accept, { photo = false } = {}) {
  return new Promise((ok) => { $('#fichier')?.remove(); const i = document.createElement('input'); i.type = 'file'; i.id = 'fichier'; i.hidden = true; if (accept) i.accept = accept; if (photo) i.capture = 'environment'; i.onchange = () => { ok(i.files[0] || null); i.remove(); }; i.oncancel = () => { ok(null); i.remove(); }; document.body.append(i); i.click(); });
}
export const IMAGES = 'image/*,.heic,.heif,application/pdf,.pdf';
export function telecharge(blob, nom) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(T('Fichier enregistré dans les téléchargements')); }
/** Menu Partager du téléphone si le format y est accepté, sinon téléchargement. */
export async function partage(blob, nom) {
  const f = new File([blob], nom, { type: blob.type });
  if (!pc() && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: nom }); return; } catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotAllowedError') { feuille(`<p style="margin-bottom:14px">${T('Le fichier est prêt.')}</p>${btn(T('Partager'), { k: 'xl bloc', i: 'share', id: 'pret' })}`, nom); $('#pret').onclick = () => { ferme(); navigator.share({ files: [f], title: nom }).catch((x) => { if (x.name !== 'AbortError') telecharge(blob, nom); }); }; return; } } }
  telecharge(blob, nom);
}

/* ---- petits dessins à partir d'un tracé ---- */
export function dessinTrace(g, w = 330, h = 200) {
  const m = (p) => [p[0] * Math.PI / 180, Math.asinh(Math.tan(p[1] * Math.PI / 180))], l = g.segments.map((s) => { const n = Math.max(1, Math.ceil(s.length / 250)); return s.filter((_, i) => i % n === 0 || i === s.length - 1).map(m); }), t = l.flat(); if (!t.length) return '';
  const xs = t.map((p) => p[0]), ys = t.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), k = Math.min(w * .82 / (b - a || 1e-9), h * .82 / (d - c || 1e-9)), X = (p) => (w / 2 + (p[0] - (a + b) / 2) * k).toFixed(1), Y = (p) => (h / 2 - (p[1] - (c + d) / 2) * k).toFixed(1), q = l.map((s) => 'M' + s.map((p) => X(p) + ' ' + Y(p)).join('L')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" class="dt"><rect width="${w}" height="${h}" fill="var(--m-bg)"/><g color="var(--m-courbe)" transform="scale(${w / 300})"><use href="#courbes"/></g><path d="${q}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${q}" fill="none" stroke="var(--gpx)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
/** Le profil se touche ou se survole : `sur` reçoit la distance visée, puis null. `boite` peut être redessinée pendant ce temps. */
export function suisProfil(boite, longueur, sur) {
  let actif = false; const va = (e) => { const s = $('.relief-svg', boite), D = longueur(); if (!s || !D) return; const r = s.getBoundingClientRect(), u = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); sur(u * D, u); }, fin = () => { if (actif) { actif = false; sur(null); } };
  boite.addEventListener('pointerdown', (e) => { if (!e.target.closest('.relief-svg')) return; actif = true; boite.setPointerCapture?.(e.pointerId); va(e); });
  boite.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !actif && e.target.closest('.relief-svg')) actif = true; if (actif) { if (e.pointerType === 'mouse' && !e.buttons && !e.target.closest('.relief-svg')) return fin(); va(e); } });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) boite.addEventListener(n, (e) => { if (n === 'pointerup' && e.pointerType === 'mouse') return; fin(); });
}
export function relief(pr, h, ou = -1) {
  if (!pr) return ''; const n = Math.max(1, Math.ceil(pr.length / 400)), l = pr.filter((_, i) => i % n === 0 || i === pr.length - 1), D = pr.at(-1)[0] || 1; let a = Infinity, b = -Infinity; for (const p of pr) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
  const d = 'M' + l.map((p) => `${(p[0] / D * 600).toFixed(1)} ${(h - 4 - (p[1] - a) / Math.max(20, b - a) * (h - 10)).toFixed(1)}`).join('L');
  return `<svg viewBox="0 0 600 ${h}" preserveAspectRatio="none" style="height:${h}px" class="relief-svg" aria-hidden="true"><path d="${d}L600 ${h}L0 ${h}Z" fill="var(--gpx)" opacity=".2"/><path d="${d}" fill="none" stroke="var(--gpx)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>${ou >= 0 ? `<path d="M${ou * 600} 0V${h}" stroke="var(--gps)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
}
export const bornes = (pr) => { let a = Infinity, b = -Infinity; for (const p of pr) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); } return [a, b]; };
export { distance };
