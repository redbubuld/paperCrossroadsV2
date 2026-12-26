/** Préparer un plan : par l'IA, ou à la main (coins puis points communs), et vérifier. */
import { T, distance } from '../langues.js';
import * as P from '../plans.js';
import { reglages, regle, note } from '../base.js';
import { aller, repart, dansPile, ici } from '../chemin.js';
import { ios, android, btn, rond, tete, ic, esc, avis, enLigne, tourne, inter, lig, $, $$, feuille, ferme, toast, occupe, dit, OSM, V, O, B } from '../ui.js';
import { enToile, redresse, toile, libere, mesureBords, affineToile } from '../images.js';
import { detectCorners } from '../calc/cornerdetect.js';
import { ImageViewport, Loupe } from '../visionneuse.js';
import { isConvexQuad } from '../calc/homography.js';
import { caler, precision, passages, arrondi } from '../calc/calage.js';
import { creeCarte } from '../carte.js';
import { pixelToLonLat, planUpBearing } from '../calc/georef.js';
import { currentPosition, dejaPermis } from '../capteurs.js';
import { placeParNoms, dejaLu, pret, MO } from '../place.js';
import { chercheLieux } from '../services.js';
import { chercheGardes } from '../lieux.js';
import { litPlan } from '../ia.js';
import { affineCalage, placeCalage } from '../affinage.js';
import * as H from '../horsligne.js';
import { suisPlan, dansPaquet, tuilesBoite, marge, enMo, MAX_ZONE } from '../horsligne.js';

/** Fabrique le plan redressé à partir de la photo. */
export async function prepare(p) { const r = await redresse(p, await P.fichier(p.id, 'photo'), { couleurs: p.couleurs }); await P.gardeFichier(p.id, 'plan', r.plan); await P.gardeFichier(p.id, 'mini', r.mini); p.taille = r.taille; }

/** Autour d'un calage approximatif : où chercher, à quelles échelles et sous quels angles. */
function voisinage(p) {
  const f = caler(p); if (!f || f.mirrored) return null; const g = pixelToLonLat(f.matrix, p.taille.l / 2, p.taille.h / 2), l = f.metersPerPixel * p.taille.l, a = ((planUpBearing(f.matrix) + 540) % 360) - 180;
  return { lieu: g, largeurs: [l * .6, l * 1.7], angles: [-12, -8, -4, 0, 4, 8, 12].map((d) => a + d), portee: .5 };
}

/** Compare le plan à la carte et pose des repères plus justes. Renvoie de quoi annuler ; rien ne change si le plan ne ressemble pas à la carte. */
async function affineTout(p, { lieu, signal, ...o } = {}) {
  const f = [p, await P.fichier(p.id, 'plan'), await P.fichier(p.id, 'photo')], r = lieu ? await placeCalage(...f, lieu, o) : await affineCalage(...f, o).catch((e) => { const v = e.code === 'affinage' && voisinage(p); if (!v) throw e; return placeCalage(...f, v.lieu, { ...o, ...v }); }), avant = { points: p.points, coins: p.coins, taille: p.taille, modele: p.modele }, vieux = r.r && [await P.fichier(p.id, 'plan'), await P.fichier(p.id, 'mini')];
  signal?.throwIfAborted(); if (r.r) { await P.gardeFichier(p.id, 'plan', r.r.plan); await P.gardeFichier(p.id, 'mini', r.r.mini); p.coins = r.coins; p.taille = r.r.taille; } p.points = r.points; p.modele = 'auto'; await P.garde(p);
  return async () => { if (vieux) { await P.gardeFichier(p.id, 'plan', vieux[0]); await P.gardeFichier(p.id, 'mini', vieux[1]); } Object.assign(p, avant); await P.garde(p); suisPlan(p); };
}

/* ---- correction de la photo par l'IA : le travail continue même si on quitte l'écran ---- */
const travaux = new Map(); export const enTravail = () => [...travaux.values()].some((w) => w.etat === 'encours');
/** `refait` : demandé depuis le menu, le cadrage est donc repris même s'il avait été réglé à la main ; on peut annuler. */
export function lance(p, { refait = false } = {}) {
  if (travaux.get(p.id)?.etat === 'encours') return; const w = { etat: 'encours', pas: 0, sur: null, refait }; travaux.set(p.id, w); const avance = (n) => { w.pas = n; w.sur?.(); }, id = p.id;
  (async () => {
    const photo = await P.fichier(id, 'photo'), jeu = p.photo, lu = await litPlan(p.photo, photo); if (P.plan(id) !== p || p.photo !== jeu) return; /* plan supprimé ou photo changée entre-temps */
    avance(1); const avant = refait && p.taille ? { coins: p.coins, courbe: p.courbe, blancs: p.blancs, couleurs: p.couleurs, coinsMain: p.coinsMain, taille: p.taille } : null, vieux = avant && [await P.fichier(id, 'plan'), await P.fichier(id, 'mini')];
    if (lu.coins && (refait || !p.coinsMain)) { const m = await mesureBords(jeu, photo, lu.coins, lu.courbe).catch((e) => { console.warn('bords', e); return { coins: lu.coins, courbe: null }; }); p.coins = m.coins; p.courbe = m.courbe; p.coinsMain = false; p.coinsTrouves = true; } p.blancs = lu.blancs; p.couleurs = true; avance(2);
    await prepare(p); await P.garde(p); if (avant) w.annule = async () => { await P.gardeFichier(id, 'plan', vieux[0]); await P.gardeFichier(id, 'mini', vieux[1]); Object.assign(p, avant); await P.garde(p); };
    w.sans = !lu.coins && !p.coinsMain && !p.coinsTrouves; w.etat = 'ok'; avance(3);
  })().catch((e) => { console.warn('IA', e); w.etat = 'rate'; w.erreur = e; w.sur?.(); });
}

/* centre du dernier plan placé : le suivant est souvent dans la même région */
const dernierLieu = (sauf) => { const b = P.plans().filter((q) => q.id !== sauf && !q.exemple && P.aPhoto(q) && P.estCale(q)).map((q) => P.emprise(q)).find(Boolean); return b ? { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 } : null; };

/* où chercher le plan : un seul endroit approximatif suffit, l'échelle est trouvée toute seule. `rate` : la recherche automatique n'a rien donné */
const feuilleSeul = (p, { rate, pese, coupe } = {}) => feuille(`<p style="margin-bottom:14px">${coupe ? T('La recherche automatique s’est arrêtée avant la fin. Dites où se trouve le plan, à peu près : c’est plus léger.') : rate ? T('Le plan n’a pas été reconnu tout seul. Dites où il se trouve, à peu près.') : T('L’app compare votre plan à la carte et le place toute seule, sans IA. Où se trouve-t-il, à peu près ?')}</p>${rate && p.nomsLus?.length ? `<p class="gris petit" style="margin-bottom:8px">${T('Noms lus sur le plan : touchez celui qui est juste.')}</p><div class="puces" style="margin-bottom:14px">${p.nomsLus.map((n) => `<button type="button" class="puce" data-fait="seul-nom:${esc(encodeURIComponent(n))}">${esc(n)}</button>`).join('')}</div>` : ''}<div class="bloc-c">${rate ? '' : lig('auto_fix_high', V, T('Lire les noms écrits sur le plan'), pese ? T('{n} Mo à télécharger, une seule fois', { n: MO }) : T('L’app trouve l’endroit toute seule'), '', { fait: 'seul-noms' })}${p.lieu ? lig('photo_camera', V, T('Là où la photo a été prise'), '', '', { fait: 'seul-photo' }) : ''}${lig('my_location', B, T('Là où je suis'), '', '', { fait: 'seul-ici' })}${lig('search', O, T('Un lieu écrit sur le plan'), T('Un village au milieu du plan, par exemple'), '', { fait: 'seul-lieu' })}${p.points.length ? lig('map', V, T('L’endroit affiché sur la carte'), '', '', { fait: 'seul-carte' }) : ''}</div>${btn(T('Placer les repères moi-même'), { k: 'xl bloc clair', fait: 'ferme' })}`, T('Placer le plan tout seul'));
/* le lecteur de noms est lourd : sur un forfait mobile, on demande avant de le télécharger */
const lourd = async () => { if (await pret()) return false; const c = navigator.connection; return !!(c?.saveData || c?.type === 'cellular'); };

const nonTrouve = { html: () => `${tete('', { ret: 'plans' })}<div class="vide"><h2>${T('Ce plan n’existe plus')}</h2></div>` };
const avec = (f) => (id) => { const p = P.plan(id); return p ? f(p) : nonTrouve.html(); };

/* coins affichés dans la photo tournée, gardés dans la photo d'origine */
const tourneP = ({ x, y }, { l, h }, q) => [{ x, y }, { x: h - y, y: x }, { x: l - x, y: h - y }, { x: y, y: l - x }][q];
const detourneP = ({ x, y }, { l, h }, q) => [{ x, y }, { x: y, y: h - x }, { x: l - x, y: h - y }, { x: l - y, y: x }][q];
/* une couleur par repère, la même sur la photo, la carte et les étiquettes */
const TEINTES = ['#1a73e8', '#c2570a', '#17713a', '#8430ce', '#c5221f', '#007b83'], teinte = (i) => TEINTES[i % TEINTES.length];
function dessineRepere(g, x, y, i, actif) { g.save(); g.translate(x, y); if (actif) g.scale(1.2, 1.2); g.fillStyle = teinte(i); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-4, -8, -12, -14, -12, -24); g.arc(0, -24, 12, Math.PI, 0); g.bezierCurveTo(12, -14, 4, -8, 0, 0); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '800 12px "Plus Jakarta Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, 0, -24); g.restore(); }

const etapes = () => [['auto_awesome', T('Photo lue par l’IA')], ['crop_free', T('Cadrage, perspective et gondolement corrigés')], ['contrast', T('Couleurs et ombres corrigées')]];

const etapesHtml = (pas) => etapes().map(([i, x], k) => `<div class="lig etape ${k <= pas ? '' : 'apres'}">${k < pas ? ic('check_circle', 'f') : k === pas ? tourne : ic(i)}<span class="t"><b>${x}</b></span></div>`).join('');

export default {
  auto: { onglet: 'plans', large: 1, html: avec((p) => { const w = travaux.get(p.id), rate = w?.etat === 'rate';
    return `${tete(T('Préparation du plan'), { ret: 'plans' })}<div class="photo" id="prep"></div>${rate || !w ? `<div class="panneau bord">${avis('error', `${w ? dit(w.erreur) : T('La lecture a été interrompue.')} ${T('Votre photo est gardée.')}`, 'err nm')}<div class="colonne" style="margin-top:14px">${btn(T('Réessayer'), { k: 'bloc clair', i: 'auto_awesome', fait: 'relire:' + p.id, non: !enLigne() || !reglages.cleIA })}${btn(T('Continuer à la main'), { k: 'bloc', va: `${p.taille ? 'calage' : 'coins'}/${p.id}` })}</div></div>`
      : `<div class="panneau bord"><div id="etapes" aria-live="polite">${etapesHtml(w.pas)}</div><div class="gris petit">${T('Une seule demande à l’IA. L’app place ensuite le plan sur la carte, sur votre appareil.')}</div></div>`}`; }),
    apres(id, rend) { const p = P.plan(id); if (!p) return; let u, mort = false; P.fichier(id, 'photo').then((b) => { if (mort || !b) return; u = URL.createObjectURL(b); const z = $('#prep'); if (z) z.innerHTML = `<img src="${u}" alt="">`; });
      const w = travaux.get(id), suite = () => { if (mort) return; if (w.etat === 'encours') { const z = $('#etapes'); if (z) z.innerHTML = etapesHtml(w.pas); return; } if (w.etat !== 'ok') { rend(); return; } travaux.delete(id); const c = P.estCale(p), e = `${w.sans ? 'coins' : c ? 'verif' : 'calage'}/${id}`; aller(e, { remplace: true }).then(() => { if (w.sans) toast(T('L’IA n’a pas trouvé les coins : vérifiez-les.')); else if (w.annule) toast(T('Photo corrigée'), [T('Annuler'), async () => { await w.annule(); suisPlan(p); if (ici() === e) repart(e); }]); }); };
      if (w) { w.sur = suite; if (w.etat === 'ok') setTimeout(suite); } return () => { mort = true; if (w) w.sur = null; if (u) URL.revokeObjectURL(u); }; } },

  coins: { onglet: 'plans', large: 1, html: avec((p) => `${tete(T('Coins du plan'), { ret: 'plans', dr: rond('document_scanner', T('Détecter les coins'), { fait: 'coins-cherche' }) + rond('rotate_right', T('Tourner d’un quart'), { fait: 'pivote' }) })}<div class="photo" id="zc"><span class="etiq">${ic('touch_app', 's')}${p.coinsTrouves || p.coinsMain ? T('Vérifiez les coins, glissez-les si besoin') : T('Placez les 4 coins du plan')}</span></div><div class="actions">${btn(T('Toute la photo'), { k: 'clair', i: 'crop_free', fait: 'coins-tout' })}${btn(T('Redresser'), { i: 'arrow_forward', fait: 'coins-suite', id: 'suite' })}</div>`),
    apres(id) { const p = P.plan(id); if (!p) return; let mort = false, src, vue, q = p.quarts, coins = p.coins.map((c) => ({ ...c })); const b = note('coins'); if (b?.id === id && b.photo === p.photo.l + '/' + p.photo.h) { coins = b.coins; q = b.q; } /* page rechargée en plein réglage : on reprend où on en était */ const retient = () => note('coins', { id, photo: S.l + '/' + S.h, coins, q }); const z = $('#zc'), S = p.photo;
      const v = new ImageViewport(z, { background: '#111', padding: 34, hitTest: (x, y) => { let k = -1, d = 34; coins.forEach((c, i) => { const s = v.toScreen(...Object.values(tourneP(c, S, q))), e = Math.hypot(s.x - x, s.y - y); if (e < d) { d = e; k = i; } }); return k < 0 ? null : { k }; },
        onDragStart: (h, pt) => { h.d = pt; h.c = tourneP(coins[h.k], S, q); }, /* la poignée ne saute pas sous le doigt */
        onDrag: (h, pt, doigt) => { const w = q % 2 ? S.h : S.l, H = q % 2 ? S.l : S.h, a = { x: Math.min(w, Math.max(0, h.c.x + pt.x - h.d.x)), y: Math.min(H, Math.max(0, h.c.y + pt.y - h.d.y)) }; coins[h.k] = detourneP(a, S, q); l.show(v, a, doigt); $('#suite').disabled = !isConvexQuad(coins); }, onDragEnd: () => { l.hide(); retient(); },
        overlay: (g) => { const s = coins.map((c) => v.toScreen(...Object.values(tourneP(c, S, q)))); g.beginPath(); s.forEach((a, i) => g[i ? 'lineTo' : 'moveTo'](a.x, a.y)); g.closePath(); g.fillStyle = 'rgba(134,207,155,.14)'; g.fill(); g.strokeStyle = isConvexQuad(coins) ? '#86cf9b' : '#f4b3ad'; g.lineWidth = 3; g.stroke(); for (const a of s) { g.beginPath(); g.arc(a.x, a.y, 12, 0, 7); g.fillStyle = '#17713a'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); } } });
      const l = new Loupe(z), montre = () => { const w = q % 2 ? src.height : src.width, h = q % 2 ? src.width : src.height; libere(vue); vue = toile(w, h); const g = vue.getContext('2d'); g.translate(w / 2, h / 2); g.rotate(q * Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2); v.setImage(vue); };
      P.fichier(id, 'photo').then(enToile).then((c) => { if (mort) return libere(c); src = c; montre(); }).catch((e) => toast(dit(e)));
      const pose = (c) => { coins = c; retient(); v.requestRender(); $('#suite').disabled = !isConvexQuad(coins); };
      this.actions = { 'coins-tout': () => pose([{ x: 0, y: 0 }, { x: S.l, y: 0 }, { x: S.l, y: S.h }, { x: 0, y: S.h }]), 'coins-cherche': () => { if (!src) return; const c = detectCorners(src); if (c) pose(affineToile(src, c)); else toast(T('Coins non trouvés : placez-les à la main.')); }, pivote: () => { if (!src) return; q = (q + 1) % 4; retient(); montre(); }, 'coins-suite': async () => {
        if (!isConvexQuad(coins)) return; const change = !p.taille || q !== p.quarts || coins.some((c, i) => Math.hypot(c.x - p.coins[i].x, c.y - p.coins[i].y) > .5);
        try { if (change) { if (coins.some((c, i) => Math.hypot(c.x - p.coins[i].x, c.y - p.coins[i].y) > Math.max(S.l, S.h) * .04)) p.courbe = null; /* autre cadrage : le gondolement mesuré ne vaut plus */ Object.assign(p, { coins, quarts: q, coinsMain: true }); await occupe(T('Redressement du plan…'), () => prepare(p)); await P.garde(p); suisPlan(p); } note('coins', null); await aller(`${dansPile('calage/' + id) || !P.estCale(p) ? 'calage' : 'verif'}/${id}`); } catch (e) { console.warn(e); toast(dit(e)); } } };
      return () => { mort = true; v.destroy(); l.destroy(); libere(src); libere(vue); }; } },

  /* Deux vues, chacune avec un viseur au centre, comme dans PaperNav : on amène le même endroit sous les deux viseurs, puis on ajoute le repère. */
  calage: { onglet: 'plans', large: 1, html: avec((p) => `${tete(T('Placez les repères'), { ret: 'plans', dr: `<span class="etiq pos" id="prec" hidden></span>${rond('crop_free', T('Corriger les coins'), { va: 'coins/' + p.id })}` })}<div class="deux viseurs"><div class="zone sombre" id="zp"><span class="etiq">${ic('image', 's')}${T('Votre photo')}</span><i class="viseur"></i><div class="fl-a bd colonne">${rond('link', T('La carte suit la photo'), { k: 'ombre', fait: 'lie', id: 'lien' })}</div></div>
    <div class="bande" id="bande" aria-live="polite"><span class="num" id="num">1</span><span id="cons"></span></div>
    <div class="zone" id="zm"><span class="etiq">${ic('map', 's')}${enLigne() ? T('Carte') : T('Carte hors ligne')}</span><i class="viseur"></i><div class="fl-a hd colonne">${rond('search', T('Chercher un lieu'), { k: 'ombre', fait: 'lieu' })}</div><div class="fl-a bd colonne">${rond('visibility', T('Superposer la photo sur la carte'), { k: 'ombre', fait: 'superpose', id: 'oeil' })}${rond('my_location', T('Centrer sur ma position'), { k: 'ombre', fait: 'ici', id: 'bici' })}</div>${OSM}</div></div>
    <div class="reperes" id="reperes"></div><div class="actions">${btn(T('Terminer'), { k: 'clair', fait: 'cale', id: 'suite', non: 1 })}${btn(T('Ajouter le repère'), { i: 'add_location_alt', fait: 'ajoute-repere' })}</div>`),
    async apres(id, rend) { const p = P.plan(id); if (!p) return; if (!p.taille) { aller('coins/' + id, { remplace: true }); return; }
      let mort = false, img, C = null, url, marques = [], voit = false, suivi; const ps = passages(p), pts = p.points, zp = $('#zp'), parti = () => mort || !zp.isConnected;
      const garde = async () => { await P.garde(p); suisPlan(p); }, ici_ = (q) => ps.versPlan(q.p);
      /* dès que le plan est calé, la carte va d'elle-même à l'endroit visé sur la photo */
      const accompagne = () => { clearTimeout(suivi); suivi = setTimeout(() => { const f = !mort && C && reglages.lie && img && caler(p); if (!f || f.mirrored) return; const c = v.center(); if (c.x < 0 || c.y < 0 || c.x > p.taille.l || c.y > p.taille.h) return; const g = pixelToLonLat(f.matrix, c.x, c.y), m = Math.sqrt(Math.abs(f.matrix.a * f.matrix.e - f.matrix.b * f.matrix.d)) / v.scale; C.m.easeTo({ center: [g.lon, g.lat], zoom: Math.min(18, Math.log2(40075016.7 / 512 / m)), duration: 350 }); }, 120); };
      const v = new ImageViewport(zp, { background: '#2b2620', padding: 8, maxScale: 6, allowCenterOut: true, onViewChange: accompagne,
        overlay: (g) => pts.forEach((q, i) => { const [a, b] = ici_(q), s = v.toScreen(a, b); dessineRepere(g, s.x, s.y, i, v.glisse === i); }),
        hitTest: (x, y) => { let k = -1, m = 28; pts.forEach((q, i) => { const [a, b] = ici_(q), s = v.toScreen(a, b), d = Math.hypot(s.x - x, s.y - 18 - y); if (d < m) { m = d; k = i; } }); return k < 0 ? null : { k }; },
        onDragStart: (h, q) => { v.glisse = h.k; h.p = ici_(pts[h.k]); h.d = q; }, onDrag: (h, q) => { pts[h.k].p = ps.versPhoto([Math.min(p.taille.l, Math.max(0, h.p[0] + q.x - h.d.x)), Math.min(p.taille.h, Math.max(0, h.p[1] + q.y - h.d.y))]); h.bouge = true; }, onDragEnd: (h) => { v.glisse = null; if (h?.bouge) { maj(); garde(); } } });
      if (window.__essai) window.__vue = v;
      const retire = (i) => { const [x] = pts.splice(i, 1); maj(); garde(); toast(T('Repère {n} retiré', { n: i + 1 }), [T('Annuler'), () => { if (mort) return; pts.splice(i, 0, x); maj(); garde(); }]); };
      function maj() {
        if (mort) return; const f = caler(p), pr = precision(p), n = pts.length; v.requestRender(); if (!f) voit = false;
        if (C) { marques.forEach((m) => m.remove()); marques = pts.map((q, i) => { const e = document.createElement('div'); e.className = 'epingle'; e.innerHTML = `<i style="background:${teinte(i)}"><b>${i + 1}</b></i>`; e.setAttribute('aria-label', T('Repère {n}', { n: i + 1 })); const m = new C.gl.Marker({ element: e, anchor: 'bottom', draggable: true }).setLngLat([q.gps.lon, q.gps.lat]).addTo(C.m); m.on('dragend', () => { const g = m.getLngLat(); q.gps = { lon: g.lng, lat: g.lat }; maj(); garde(); }); return m; }); C.photo(url, voit ? f : null, p.taille); }
        $('#num').textContent = n + 1; $('#num').style.background = teinte(n); $('#oeil').disabled = !f; $('#oeil').classList.toggle('actif', voit); $('#lien').disabled = !f; $('#lien').classList.toggle('actif', !!f && reglages.lie); $('#suite').disabled = !f || f.mirrored;
        const z = $('#prec'); z.hidden = !pr; if (pr) z.textContent = `± ${distance(arrondi(pr.metres))}`; const mal = f?.mirrored || (pr && (pr.mauvais || pr.faux >= 0)); $('#bande').classList.toggle('mal', !!mal);
        $('#cons').textContent = !n ? T('Amenez le même endroit sous les deux viseurs : un carrefour, un pont, une église.') : n === 1 ? T('Visez un 2e endroit, le plus loin possible du premier.') : !f ? T('Les repères se touchent : écartez-les.') : f.mirrored ? T('Image inversée : deux repères ont sans doute été échangés.') : !pr ? T('Plan calé. Touchez « Affiner », ou ajoutez un 3e repère.') : pr.faux >= 0 ? T('Le repère {n} semble mal placé.', { n: pr.faux + 1 }) : pr.mauvais ? T('Précis à environ {d} seulement. Corrigez ou ajoutez un repère.', { d: distance(arrondi(pr.metres)) }) : T('Calé à environ {d}', { d: distance(arrondi(pr.metres)) });
        const r = $('#reperes'), avant = r.scrollLeft; r.innerHTML = (f && !f.mirrored ? `<button type="button" class="puce affine" data-fait="affine">${ic('auto_fix_high', 's')}${T('Affiner')}</button>` : `<button type="button" class="puce affine" data-fait="seul">${ic('auto_fix_high', 's')}${T('Placer tout seul')}</button>`) + pts.map((q, i) => `<span class="jeton ${pr?.faux === i ? 'mal' : ''}" style="--c:${teinte(i)}"><button type="button" data-fait="vise:${i}" aria-label="${T('Voir le repère {n}', { n: i + 1 })}"><i></i>${i + 1}${f?.residuals && f.rmsMeters != null ? ` · ${distance(f.residuals[i])}` : ''}</button><button type="button" data-fait="retire:${i}" aria-label="${T('Retirer le repère {n}', { n: i + 1 })}">${ic('close', 's')}</button></span>`).join('') + (n > 2 ? [['auto', T('Auto')], ['similarity', T('Similitude')], ['affine', T('Affine')]].map(([k, t]) => `<button type="button" class="puce ${(p.modele || 'auto') === k ? 'on' : ''}" aria-pressed="${(p.modele || 'auto') === k}" data-fait="modele:${k}">${t}</button>`).join('') : ''); r.scrollLeft = avant;
      }
      this.actions = {
        'ajoute-repere': () => { if (!C || !img) return; const c = v.center(); if (c.x < 0 || c.y < 0 || c.x > p.taille.l || c.y > p.taille.h) return toast(T('Le viseur de la photo est en dehors du plan')); const g = C.m.getCenter(), n = pts.length; if (n && Math.hypot(...ici_(pts[n - 1]).map((a, i) => a - [c.x, c.y][i])) < 3) return toast(T('Déplacez d’abord la photo et la carte vers un autre endroit')); pts.push({ p: ps.versPhoto([c.x, c.y]), gps: { lon: g.lng, lat: g.lat } }); maj(); garde(); const r = $('#reperes'); r.scrollLeft = 0; },
        vise: (i) => { const q = pts[i]; if (!q) return; const [a, b] = ici_(q); v.centerOn(a, b, Math.max(v.scale, v.fitScale() * 3)); clearTimeout(suivi); C?.m.easeTo({ center: [q.gps.lon, q.gps.lat], zoom: Math.max(C.m.getZoom(), 15) }); }, retire: (i) => retire(+i), modele: (k) => { p.modele = k; maj(); garde(); },
        affine: async () => {
          if (!enLigne() && !H.zoneIci()) return toast(T('Affiner a besoin de la carte : connectez-vous au réseau.')); const av = precision(p);
          try { const annule = await occupe(T('Comparaison avec la carte…'), () => affineTout(p)); if (mort) return; suisPlan(p); rend(); const ap = precision(p); toast(ap ? T('Calage affiné : environ {d}', { d: distance(arrondi(ap.metres)) }) : T('Calage affiné'), [T('Annuler'), async () => { await annule(); if (ici() === 'calage/' + id) rend(); }]); }
          catch (e) { console.info('affinage', e); toast(e.code === 'affinage' ? T('Le plan ne ressemble pas assez à la carte ici. Placez les repères plus précisément.') : dit(e)); if (av) maj(); } },
        seul: () => { if (!enLigne() && !H.zoneIci()) return toast(T('Il faut la carte pour comparer : connectez-vous au réseau.')); lourd().then((pese) => feuilleSeul(p, { pese })); },
        'seul-noms': () => { ferme(); return auto({ noms: true }); }, 'seul-nom': (n) => feuilleLieu(seul, decodeURIComponent(n)),
        'seul-photo': () => { ferme(); return seul(p.lieu); }, 'seul-carte': () => { ferme(); const c = C?.m.getCenter(); return c && seul({ lon: c.lng, lat: c.lat }); }, 'seul-lieu': () => feuilleLieu(seul),
        'seul-ici': async () => { ferme(); const c = await occupe(T('Recherche du GPS…'), () => currentPosition()); if (mort) return; return c ? seul({ lon: c.longitude, lat: c.latitude }) : toast(T('Position pas encore connue')); },
        lie: () => { regle({ lie: !reglages.lie }); maj(); if (reglages.lie) accompagne(); },
        superpose: () => { voit = !voit; maj(); }, cale: () => aller('verif/' + id),
        ici: async () => { const b = $('#bici'); b.classList.add('actif'); const c = await currentPosition(); b.classList.remove('actif'); if (!C || mort) return; if (!c) return toast(T('Position pas encore connue')); C.position(c); C.m.jumpTo({ center: [c.longitude, c.latitude], zoom: Math.max(C.m.getZoom(), 14) }); },
        lieu: () => { if (!enLigne() && !H.zoneIci()) return toast(T('La recherche a besoin du réseau')); feuilleLieu((o) => { if (C) vaLieu(C, o); }); } };
      const place = async () => { suisPlan(p); const ap = precision(p); await aller('verif/' + id); toast(ap ? T('Plan placé tout seul, à environ {d}', { d: distance(arrondi(ap.metres)) }) : T('Plan placé tout seul')); };
      const sur = T('Recherche du plan sur la carte…');
      /** Autour d'un lieu donné. Les noms déjà lus servent encore : ils sont comparés à ceux de la carte à cet endroit. */
      async function seul(lieu) {
        p.zone = { lon: lieu.lon, lat: lieu.lat, nom: lieu.nom || '' };
        try {
          const ok = await occupe(sur, async (avance, signal) => {
            const essaie = (q, o = {}) => affineTout(p, { lieu: q, signal, avance: (v) => avance(v, sur), ...o }); try { await essaie(lieu); return true; } catch (e) { if (e.code !== 'affinage') throw e; }
            return dejaLu(p) && !!(await placeParNoms(p, null, { essaie, signal, proches: [lieu], enLigne: false })).place;
          }, { stop: T('Arrêter') });
          if (parti()) return; if (ok) return await place(); throw Object.assign(new Error('zone'), { code: 'affinage' });
        } catch (e) { console.info('placement', e); if (mort || e.code === 'annule') return; if (C) C.m.jumpTo({ center: [lieu.lon, lieu.lat], zoom: Math.max(12, C.m.getZoom()) }); toast(e.code === 'affinage' ? T('Endroit non reconnu. Essayez avec un lieu au milieu du plan, ou placez deux repères.') : dit(e)); }
      }
      /** Du plus rapide au plus lent : l'endroit indiqué ou celui de la photo, les noms du plan comparés à la carte de ces endroits, puis ces noms cherchés dans le monde. */
      async function auto({ noms = false } = {}) {
        const textes = { outil: T('Préparation du lecteur de noms, une seule fois…'), lecture: T('Lecture des noms du plan…'), region: T('Recherche de ces noms dans le monde…'), carte: sur }; let droit = p.quarts, dernier = null;
        note('auto', id); /* effacé à la fin : s'il en reste une trace à l'ouverture, la page a été coupée en route */
        try {
          const ok = await occupe(sur, async (avance, signal) => {
            const essaie = (lieu, o = {}) => affineTout(p, { lieu, signal, avance: (v) => avance(v, sur), ...o }), tente = async (l) => { try { await essaie(l); return true; } catch (e) { if (e.code !== 'affinage') throw e; dernier = l; return false; } };
            const surs = (p.zone?.auto ? [p.lieu, p.zone] : [p.zone, p.lieu]).filter(Boolean), lisible = enLigne() || await pret(), droit = p.coinsMain || !lisible; /* un plan pas encore vérifié à l'œil est peut-être de travers : ses textes le diront d'abord */
            if (droit && !noms) for (const l of surs) if (await tente(l)) return true;
            const moi = await dejaPermis() ? currentPosition({ timeout: 6000 }).then((c) => c && { lon: c.longitude, lat: c.latitude }) : Promise.resolve(null); let r = null;
            if (lisible) try { r = await placeParNoms(p, await P.fichier(id, 'photo'), { essaie, signal, enLigne: enLigne(), dabord: noms ? [] : surs, essaye: droit, zone: p.zone?.auto ? null : p.zone, proches: [...surs, await moi, dernierLieu(id)].filter(Boolean), dis: (e, v) => avance(v, textes[e]), tourne: async (q) => { p.quarts = ((p.quarts || 0) + q) % 4; await prepare(p); await P.garde(p); } }); p.nomsLus = r.noms.slice(0, 6).map((n) => n.q); await P.garde(p); if (r.place) return true; } catch (e) { signal.throwIfAborted(); console.warn('lecture des noms', e); }
            const c = await moi; return c && !noms ? tente(c) : false;
          }, { stop: T('Placer les repères moi-même') });
          if (parti()) return; if (ok) return await place(); if (p.quarts !== droit) await rend(); feuilleSeul(p, { rate: true });
        } catch (e) { if (parti()) return; if (p.quarts !== droit) await rend(); if (e.code === 'annule') return; console.warn(e); toast(dit(e)); }
        finally { note('auto', null); }
      }
      maj(); const coupe = note('auto') === id; if (coupe) note('auto', null);
      if (!pts.length && coupe) { p.seulVu = true; feuilleSeul(p, { coupe }); } else if (!pts.length && !p.seulVu && (enLigne() || H.zoneIci())) { p.seulVu = true; P.garde(p); const f = lourd().then((l) => { if (mort) return; if (l && !p.lieu && !p.zone) feuilleSeul(p, { pese: true }); else return auto(); }); if (ios || android) { await f; if (parti()) return void v.destroy(); } /* téléphone : la photo et la carte ne s'ouvrent qu'après, pour garder de la mémoire */ } const blob = await P.fichier(id, 'plan'); if (mort || !blob) return; url = URL.createObjectURL(blob); enToile(blob).then((c) => { if (mort) return libere(c); img = c; v.setImage(c); });
      const b = P.emprise(p); creeCarte($('#zm'), { b, options: { dragRotate: false, touchPitch: false, ...(b ? {} : p.zone || p.lieu ? { center: [(p.lieu || p.zone).lon, (p.lieu || p.zone).lat], zoom: 13 } : {}) } }).then((c) => { if (mort || !c) return c?.detruit(); C = c; c.m.touchZoomRotate.disableRotation(); c.opacite = 60; if (p.gpx) c.trace(p.gpx.segments); maj(); if (!b && !p.lieu && !p.zone) dejaPermis().then((ok) => ok && currentPosition()).then((k) => { if (k && !mort && !P.emprise(p)) { c.position(k); c.m.jumpTo({ center: [k.longitude, k.latitude], zoom: 13 }); } }); }).catch((e) => { console.warn(e); toast(T('La carte ne s’affiche pas sur cet appareil.')); });
      return () => { mort = true; clearTimeout(suivi); v.destroy(); C?.detruit(); if (url) URL.revokeObjectURL(url); libere(img); }; } },

  verif: { onglet: 'plans', large: 1, html: avec((p) => { const pr = precision(p), l = (i, a, b, dr) => `<div class="lig serre"><span class="vert">${ic(i, 'f')}</span><span class="t"><b>${a}</b><small>${b}</small></span>${dr}</div>`, tr = p.gpx?.segments.length, deja = dansPaquet(p), b = P.emprise(p), n = b && tuilesBoite(marge(b));
    return `${tete(T('Vérifier le plan'), { ret: 'plans' })}<div class="cote-pc"><div class="zone" id="zv"><span class="etiq">${esc(p.nom)}</span><div class="fl-a hd">${rond('layers', T('Calques'), { k: 'ombre', fait: 'calques:' + p.id })}</div>${OSM}</div><div class="panneau bord">
    ${l('crop_free', T('Photo redressée'), T('Un bord de travers ? Reprenez les coins'), btn(T('Corriger'), { k: 'txt', va: 'coins/' + p.id }))}
    ${l('my_location', T('Calage'), pr ? (pr.mauvais ? T('Écart d’environ {d}, à corriger', { d: distance(arrondi(pr.metres)) }) : T('Précis à environ {d}', { d: distance(arrondi(pr.metres)) })) : T('Précision inconnue avec 2 points'), btn(T('Corriger'), { k: 'txt', va: 'calage/' + p.id }))}
    ${tr ? l('route', T('Tracé GPX'), distance(p.gpx.distance), `<span class="lot">${btn(T('Corriger'), { k: 'txt', fait: 'corrige:' + p.id })}${btn(T('Retirer'), { k: 'txt', fait: 'gpx-retire' })}</span>`) : l('route', T('Sans GPX'), T('Facultatif'), btn(T('Ajouter'), { k: 'txt', fait: 'gpx-ajoute:' + p.id }))}
    ${deja ? l('download_for_offline', T('Carte hors ligne'), T('Déjà comprise dans {n}', { n: esc(deja.nom) }), '') : n > MAX_ZONE ? l('download_for_offline', T('Carte hors ligne'), T('Zone trop grande : choisissez-la dans Réglages'), '') : l('download_for_offline', T('Carte hors ligne'), n ? T('La zone du plan, environ {n} Mo', { n: enMo(n) }) : '', inter(p.horsLigne, T('Garder la carte hors ligne'), 'hl:' + p.id))}
    ${btn(T('Enregistrer'), { k: 'xl bloc haut-16', i: 'check', fait: 'enregistre' })}</div></div>`; }),
    apres(id, rend) { const p = P.plan(id); if (!p) return; if (!P.estCale(p)) { aller('calage/' + id, { remplace: true }); return; } let C, mort = false;
      creeCarte($('#zv'), { b: P.emprise(p) }).then(async (c) => { if (mort || !c) return c?.detruit(); C = c; carteVisible = c; await c.plan(p, { reglable: true }); }).catch(() => toast(T('La carte ne s’affiche pas sur cet appareil.')));
      this.actions = {
        'gpx-retire': async () => { const g = p.gpx, e = p.edit; Object.assign(p, { gpx: P.sansTrace(g), edit: null }); delete p.trait; delete p.gpxIA; await P.garde(p); rend(); toast(T('Tracé retiré'), [T('Annuler'), async () => { Object.assign(p, { gpx: g, edit: e }); await P.garde(p); if (ici() === 'verif/' + id) rend(); }]); },
        enregistre: async () => { p.fini = true; await P.garde(p); suisPlan(p); await repart('suivre/' + id); toast(T('Plan enregistré')); } };
      return () => { mort = true; if (carteVisible === C) carteVisible = null; C?.detruit(); }; } },
};

/* ---- calques, partagés avec l'écran de suivi ---- */
let carteVisible = null; export const montreSur = (c) => { carteVisible = c; };
export const actionsCalques = {
  calques: (id) => { const p = P.plan(id); if (!p) return; const k = reglages.calques, f = P.aPhoto(p) && P.estCale(p), l = [['papier', T('Plan papier'), f], ['carte', T('Carte autour du plan'), 1], ['trace', T('Tracé'), p.gpx?.segments.length], ['pois', T('Points d’intérêt'), p.gpx?.waypoints.length]].filter((x) => x[2]);
    feuille(`<div class="bloc-c">${l.map(([c, n]) => `<div class="lig"><span class="t"><b>${n}</b></span>${inter(k[c], n, 'cal:' + c)}</div>`).join('')}</div>${f ? `<div class="bloc-c" id="btransp" ${k.papier ? '' : 'hidden'}><b>${T('Transparence de la photo')}</b><label class="curseur"><span>${ic('map', 's')}${T('Carte')}</span><input type="range" min="0" max="100" value="${reglages.opacite}" id="opacite" aria-label="${T('Opacité de la photo')}"><span>${T('Photo')}${ic('image', 's')}</span></label></div>` : ''}`, T('Calques'));
    $('#opacite')?.addEventListener('input', (e) => { regle({ opacite: +e.target.value }); carteVisible?.regleOpacite(+e.target.value); }); },
  'b:cal': (c, on) => { regle({ calques: { ...reglages.calques, [c]: on } }); carteVisible?.calques(); const z = $('#btransp'); if (z) z.hidden = !reglages.calques.papier; },
};

/* ---- recherche d'un lieu, sans envoi à chaque lettre ---- */
export const vaLieu = (C, o) => (o.boite ? C.m.fitBounds([[o.boite[0], o.boite[3]], [o.boite[2], o.boite[1]]], { maxZoom: 15, padding: 20, duration: 600 }) : C.m.flyTo({ center: [o.lon, o.lat], zoom: 14, duration: 600 }));
export function feuilleLieu(sur, q = '') {
  feuille(`<form id="flieu"><div class="champ">${ic('search')}<input id="qlieu" type="search" enterkeyhint="search" autocomplete="off" autofocus placeholder="${T('Un lieu dans le monde')}" aria-label="${T('Chercher un lieu')}"></div><div style="margin:12px 0">${btn(T('Chercher'), { k: 'bloc', id: 'blieu' })}</div></form><div id="rlieu" aria-live="polite"></div>`, T('Chercher un lieu'));
  $('#blieu').onclick = () => $('#flieu').requestSubmit(); $('#flieu').onsubmit = (e) => { e.preventDefault(); $('#qlieu').blur(); resultats($('#qlieu').value, $('#rlieu'), (o) => { ferme(); sur(o); }); }; if (q) { $('#qlieu').value = q; $('#flieu').requestSubmit(); }
}
/** Avec du réseau : le monde entier. Sans réseau : les villages et sommets des cartes gardées. */
async function cherche(q, pres) {
  if (enLigne()) try { return await chercheLieux(q, { pres }); } catch (e) { if (!H.zoneIci() || !['reseau', 'refus', 'quota'].includes(e.code)) throw e; }
  if (!H.zoneIci()) throw Object.assign(new Error('reseau'), { code: 'reseau' });
  return (await chercheGardes(q, pres)).map((o) => ({ ...o, detail: o.d != null ? T('À {d}, dans vos cartes gardées', { d: distance(o.d) }) : T('Dans vos cartes gardées') }));
}
export async function resultats(q, z, sur, pres) {
  if (!q.trim()) return; z.innerHTML = `<p class="gris attente">${tourne}${T('Recherche…')}</p>`; let l; try { l = await cherche(q.trim(), pres); } catch (e) { z.innerHTML = `<p class="gris">${dit(e)}</p>`; return; }
  z.innerHTML = l.length ? `<div class="bloc-c">${l.map((o, i) => `<button type="button" class="lig" data-r="${i}"><span class="t"><b>${esc(o.nom)}</b><small>${esc(o.detail)}</small></span>${ic('chevron_right')}</button>`).join('')}</div>` : `<p class="gris">${T('Aucun lieu trouvé.')}</p>`; $$('[data-r]', z).forEach((b) => { b.onclick = () => sur(l[b.dataset.r]); });
}
