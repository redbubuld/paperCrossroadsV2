/** Préparer un plan : par l'IA, ou à la main (coins puis points communs), et vérifier. */
import { T, distance } from '../langues.js';
import * as P from '../plans.js';
import { reglages, regle } from '../base.js';
import { aller, repart, dansPile, ici } from '../chemin.js';
import { btn, rond, tete, ic, esc, avis, enLigne, tourne, inter, $, $$, feuille, ferme, toast, occupe, dit, OSM } from '../ui.js';
import { enToile, redresse, toile, libere } from '../images.js';
import { ImageViewport, Loupe } from '../visionneuse.js';
import { isConvexQuad } from '../calc/homography.js';
import { caler, precision, passages, arrondi } from '../calc/calage.js';
import { creeCarte } from '../carte.js';
import { currentPosition } from '../capteurs.js';
import { chercheLieux } from '../services.js';
import { litPlan, relitTrait, caleAvecLieux } from '../ia.js';
import { suisPlan, tuilesDuPlan, enMo, MAX_TUILES } from '../horsligne.js';

/** Fabrique le plan redressé à partir de la photo. */
export async function prepare(p) { const r = await redresse(p, await P.fichier(p.id, 'photo'), { couleurs: p.couleurs }); await P.gardeFichier(p.id, 'plan', r.plan); await P.gardeFichier(p.id, 'mini', r.mini); p.taille = r.taille; P.majGpxIA(p); }

/* ---- lecture par l'IA : le travail continue même si on quitte l'écran ---- */
const travaux = new Map();
export function lance(p) {
  if (travaux.get(p.id)?.etat === 'encours') return; const w = { etat: 'encours', pas: 0, sur: null }; travaux.set(p.id, w); const avance = (n) => { w.pas = n; w.sur?.(); }, id = p.id;
  w.fin = (async () => {
    const photo = await P.fichier(id, 'photo'), jeu = p.photo, lu = await litPlan(p.photo, photo); if (P.plan(id) !== p || p.photo !== jeu) return; /* plan supprimé ou photo changée entre-temps */
    avance(1); if (!p.coinsMain) { if (lu.coins) p.coins = lu.coins; if (lu.quarts != null) p.quarts = lu.quarts; } /* des coins réglés à la main ne bougent plus */ p.couleurs = true; if (lu.trait.length) p.trait = lu.trait;
    await prepare(p); await P.garde(p); avance(3);
    const pts = await caleAvecLieux(p, lu, p.lieu).catch((e) => { console.warn('lieux', e); return []; }); if (pts.length >= 3) p.points = pts.map(({ p: a, gps }) => ({ p: a, gps })); avance(4);
    if (p.trait && (!p.gpx || !p.gpx.segments.length) && !p.gpxRetire) p.gpxIA = true; P.majGpxIA(p); await P.garde(p); w.etat = 'ok'; avance(5);
  })().catch((e) => { console.warn('IA', e); w.etat = 'rate'; w.erreur = e; w.sur?.(); });
}

const nonTrouve = { html: () => `${tete('', { ret: 'plans' })}<div class="vide"><h2>${T('Ce plan n’existe plus')}</h2></div>` };
const avec = (f) => (id) => { const p = P.plan(id); return p ? f(p) : nonTrouve.html(); };

/* coins affichés dans la photo tournée, gardés dans la photo d'origine */
const tourneP = ({ x, y }, { l, h }, q) => [{ x, y }, { x: h - y, y: x }, { x: l - x, y: h - y }, { x: y, y: l - x }][q];
const detourneP = ({ x, y }, { l, h }, q) => [{ x, y }, { x: y, y: h - x }, { x: l - x, y: h - y }, { x: l - y, y: x }][q];
const dessinePoint = (g, s, t, c, doux) => { g.beginPath(); g.arc(s.x, s.y, 15, 0, 7); g.fillStyle = c; g.globalAlpha = doux ? .8 : 1; g.fill(); g.globalAlpha = 1; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = '800 14px "Plus Jakarta Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, s.x, s.y + .5); };

const etapes = () => [['auto_awesome', T('Photo lue par l’IA')], ['crop_free', T('Perspective redressée')], ['contrast', T('Couleurs et ombres corrigées')], ['my_location', T('Plan calé avec les lieux lus')], ['route', T('Tracé converti en GPX')]];

const etapesHtml = (pas) => etapes().map(([i, x], k) => `<div class="lig etape ${k <= pas ? '' : 'apres'}">${k < pas ? ic('check_circle', 'f') : k === pas ? tourne : ic(i)}<span class="t"><b>${x}</b></span></div>`).join('');

export default {
  auto: { onglet: 'plans', large: 1, html: avec((p) => { const w = travaux.get(p.id), rate = w?.etat === 'rate';
    return `${tete(T('Préparation du plan'), { ret: 'plans' })}<div class="photo" id="prep"></div>${rate || !w ? `<div class="panneau bord">${avis('error', `${w ? dit(w.erreur) : T('La lecture a été interrompue.')} ${T('Votre photo est gardée.')}`, 'err nm')}<div class="colonne" style="margin-top:14px">${btn(T('Réessayer'), { k: 'bloc clair', i: 'auto_awesome', fait: 'relire:' + p.id, non: !enLigne() || !reglages.cleIA })}${btn(T('Continuer à la main'), { k: 'bloc', va: `${p.taille ? 'calage' : 'coins'}/${p.id}` })}</div></div>`
      : `<div class="panneau bord"><div id="etapes" aria-live="polite">${etapesHtml(w.pas)}</div><div class="gris petit">${T('L’IA lit la photo en une seule demande. Vous vérifiez ensuite le résultat.')}</div></div>`}`; }),
    apres(id, rend) { const p = P.plan(id); if (!p) return; let u, mort = false; P.fichier(id, 'photo').then((b) => { if (mort || !b) return; u = URL.createObjectURL(b); const z = $('#prep'); if (z) z.innerHTML = `<img src="${u}" alt="">`; });
      const w = travaux.get(id), suite = () => { if (mort) return; if (w.etat === 'encours') { const z = $('#etapes'); if (z) z.innerHTML = etapesHtml(w.pas); return; } if (w.etat !== 'ok') { rend(); return; } travaux.delete(id); const c = P.estCale(p); aller(`${c ? 'verif' : 'calage'}/${id}`, { remplace: true }).then(() => { if (!c) toast(T('Endroit non reconnu : placez deux points communs.')); }); };
      if (w) { w.sur = suite; if (w.etat === 'ok') setTimeout(suite); } return () => { mort = true; if (w) w.sur = null; if (u) URL.revokeObjectURL(u); }; } },

  coins: { onglet: 'plans', large: 1, html: avec((p) => `${tete(T('Coins du plan'), { ret: 'plans', dr: rond('rotate_right', T('Tourner d’un quart'), { fait: 'pivote' }) })}<div class="photo" id="zc"><span class="etiq">${ic('touch_app', 's')}${p.coinsTrouves || p.coinsMain ? T('Vérifiez les coins, glissez-les si besoin') : T('Placez les 4 coins du plan')}</span></div><div class="actions">${btn(T('Suivant'), { k: 'xl', fait: 'coins-suite', id: 'suite' })}</div>`),
    apres(id) { const p = P.plan(id); if (!p) return; let mort = false, src, vue, q = p.quarts, coins = p.coins.map((c) => ({ ...c })); const z = $('#zc'), S = p.photo;
      const v = new ImageViewport(z, { background: '#111', padding: 34, hitTest: (x, y) => { let k = -1, d = 34; coins.forEach((c, i) => { const s = v.toScreen(...Object.values(tourneP(c, S, q))), e = Math.hypot(s.x - x, s.y - y); if (e < d) { d = e; k = i; } }); return k < 0 ? null : { k }; },
        onDrag: (h, pt, doigt) => { const w = q % 2 ? S.h : S.l, H = q % 2 ? S.l : S.h, a = { x: Math.min(w, Math.max(0, pt.x)), y: Math.min(H, Math.max(0, pt.y)) }; coins[h.k] = detourneP(a, S, q); l.show(v, a, doigt); $('#suite').disabled = !isConvexQuad(coins); }, onDragEnd: () => l.hide(),
        overlay: (g) => { const s = coins.map((c) => v.toScreen(...Object.values(tourneP(c, S, q)))); g.beginPath(); s.forEach((a, i) => g[i ? 'lineTo' : 'moveTo'](a.x, a.y)); g.closePath(); g.fillStyle = 'rgba(134,207,155,.14)'; g.fill(); g.strokeStyle = isConvexQuad(coins) ? '#86cf9b' : '#f4b3ad'; g.lineWidth = 3; g.stroke(); for (const a of s) { g.beginPath(); g.arc(a.x, a.y, 12, 0, 7); g.fillStyle = '#17713a'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); } } });
      const l = new Loupe(z), montre = () => { const w = q % 2 ? src.height : src.width, h = q % 2 ? src.width : src.height; libere(vue); vue = toile(w, h); const g = vue.getContext('2d'); g.translate(w / 2, h / 2); g.rotate(q * Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2); v.setImage(vue); };
      P.fichier(id, 'photo').then(enToile).then((c) => { if (mort) return libere(c); src = c; montre(); }).catch((e) => toast(dit(e)));
      this.actions = { pivote: () => { if (!src) return; q = (q + 1) % 4; montre(); }, 'coins-suite': async () => {
        if (!isConvexQuad(coins)) return; const change = !p.taille || q !== p.quarts || coins.some((c, i) => Math.hypot(c.x - p.coins[i].x, c.y - p.coins[i].y) > .5);
        try { if (change) { Object.assign(p, { coins, quarts: q, coinsMain: true }); await occupe(T('Redressement du plan…'), () => prepare(p)); await P.garde(p); suisPlan(p); } await aller(`${dansPile('calage/' + id) || !P.estCale(p) ? 'calage' : 'verif'}/${id}`); } catch (e) { console.warn(e); toast(dit(e)); } } };
      return () => { mort = true; v.destroy(); l.destroy(); libere(src); libere(vue); }; } },

  calage: { onglet: 'plans', large: 1, html: avec((p) => `${tete(T('Caler le plan'), { ret: 'plans', dr: rond('crop_free', T('Corriger les coins'), { va: 'coins/' + p.id }) })}<div class="deux"><div class="zone sombre" id="zp"><span class="etiq">${T('Photo')}</span></div>
    <div class="zone" id="zm"><span class="etiq">${enLigne() ? T('Carte') : T('Carte hors ligne')}</span><div class="fl-a hd">${rond('search', T('Chercher un lieu'), { k: 'ombre', fait: 'lieu' })}${rond('my_location', T('Me centrer'), { k: 'ombre', fait: 'ici' })}</div>${OSM}</div></div>
    <div class="actions" style="flex-wrap:wrap"><div style="flex:1 1 100%" aria-live="polite"><b id="cons"></b><div class="gris petit" id="cons2"></div></div>${rond('undo', T('Retirer le dernier point'), { k: 'cerne', fait: 'cal-annule' })}${reglages.cleIA ? btn(T('Avec l’IA'), { k: 'clair', i: 'auto_awesome', fait: 'relire:' + p.id, non: !enLigne() }) : ''}${btn(T('Suivant'), { fait: 'cale', id: 'suite', non: 1 })}</div>`),
    async apres(id) { const p = P.plan(id); if (!p) return; if (!p.taille) { aller('coins/' + id, { remplace: true }); return; }
      let mort = false, attente = null, img, C = null, url, marques = [], ps = passages(p); const pts = p.points, zp = $('#zp'), n = () => pts.length;
      const couleur = (i) => (precision(p)?.faux === i ? '#a3261e' : '#5b3fc4'), garde = async () => { P.majGpxIA(p); await P.garde(p); suisPlan(p); };
      const v = new ImageViewport(zp, { background: '#2b2620', padding: 10, maxScale: 6, hitTest: (x, y) => { const k = pts.findIndex((q) => { const [a, b] = ps.versPlan(q.p), s = v.toScreen(a, b); return Math.hypot(s.x - x, s.y - y) < 20; }); if (k >= 0) return { k }; if (attente) { const [a, b] = ps.versPlan(attente), s = v.toScreen(a, b); if (Math.hypot(s.x - x, s.y - y) < 20) return { k: -1 }; } return null; },
        onDragStart: (h, q, d) => { h.d = d; }, onDrag: (h, q, d) => { if (!h.bouge && Math.hypot(d.x - h.d.x, d.y - h.d.y) < 8) return; h.bouge = true; const a = ps.versPhoto([q.x, q.y]); if (h.k < 0) attente = a; else pts[h.k].p = a; l.show(v, q, d); }, onDragEnd: (h) => { l.hide(); if (h.bouge) { maj(); if (h.k >= 0) garde(); } },
        onTap: (q, d) => { const k = v.opts.hitTest(d.x, d.y); if (k) { if (k.k >= 0) retire(k.k); else { attente = null; maj(); } return; } if (q.x < 0 || q.y < 0 || q.x > p.taille.l || q.y > p.taille.h) return; attente = ps.versPhoto([q.x, q.y]); maj(); },
        overlay: (g) => { pts.forEach((q, i) => { const [a, b] = ps.versPlan(q.p); dessinePoint(g, v.toScreen(a, b), i + 1, couleur(i)); }); if (attente) { const [a, b] = ps.versPlan(attente); dessinePoint(g, v.toScreen(a, b), n() + 1, '#b4500b'); } } });
      const l = new Loupe(zp), retire = (i) => { const [x] = pts.splice(i, 1); maj(); garde(); toast(T('Point retiré'), [T('Annuler'), () => { if (mort) return; pts.splice(i, 0, x); maj(); garde(); }]); };
      function maj() {
        if (mort) return; const f = caler(p), pr = precision(p), k = n(); v.requestRender();
        if (C) { marques.forEach((m) => m.remove()); marques = pts.map((q, i) => { const e = document.createElement('button'); e.className = 'repere'; e.style.background = couleur(i); e.textContent = i + 1; e.setAttribute('aria-label', T('Retirer le point {n}', { n: i + 1 })); let glisse = false; e.addEventListener('click', (x) => { x.stopPropagation(); if (!glisse) retire(i); glisse = false; }); const m = new C.gl.Marker({ element: e, draggable: true }).setLngLat([q.gps.lon, q.gps.lat]).addTo(C.m); m.on('dragstart', () => { glisse = true; }); m.on('dragend', () => { const g = m.getLngLat(); q.gps = { lon: g.lng, lat: g.lat }; setTimeout(() => { glisse = false; }, 50); maj(); garde(); }); return m; }); C.photo(url, f, p.taille); }
        $('#cons').textContent = attente ? T('Touchez le même endroit sur la carte') : k < 2 ? T('Point {n} : touchez un endroit sur la photo', { n: k + 1 }) : f?.mirrored ? T('Les points semblent inversés') : pr ? T('Calé à environ {d}', { d: distance(arrondi(pr.metres)) }) : T('{n} points communs, photo posée sur la carte', { n: k });
        $('#cons2').textContent = attente && k < 2 ? T('Rapprochez la carte pour viser juste.') : k < 2 ? T('Un carrefour, une église, un pont. Deux points suffisent.') : f?.mirrored ? T('Deux points ont sans doute été échangés. Touchez un numéro pour le retirer.') : !pr ? T('Ajoutez un 3e point éloigné pour connaître la précision.') : pr.faux >= 0 ? T('Le point {n} semble mal placé. Touchez son numéro pour le retirer.', { n: pr.faux + 1 }) : pr.mauvais ? T('Les points ne s’accordent pas bien. Retirez-en un ou ajoutez-en un autre.') : T('{n} points communs qui s’accordent bien.', { n: k });
        zp.classList.toggle('attend', !attente); $('#zm').classList.toggle('attend', !!attente); $('#suite').disabled = !f || f.mirrored;
      }
      this.actions = {
        'cal-annule': () => { if (attente) { attente = null; maj(); } else if (n()) retire(n() - 1); else toast(T('Aucun point à retirer')); },
        cale: () => aller('verif/' + id),
        ici: async () => { const c = await currentPosition(); if (!C || mort) return; if (!c) return toast(T('Position pas encore connue')); C.position(c); C.m.flyTo({ center: [c.longitude, c.latitude], zoom: 14, duration: 500 }); },
        lieu: () => { if (!enLigne()) return toast(T('La recherche a besoin du réseau')); feuilleLieu((o) => { if (C) vaLieu(C, o); }); } };
      maj(); const blob = await P.fichier(id, 'plan'); if (mort || !blob) return; url = URL.createObjectURL(blob); enToile(blob).then((c) => { if (mort) return libere(c); img = c; v.setImage(c); });
      const b = P.emprise(p); creeCarte($('#zm'), { b, options: b ? {} : p.lieu ? { center: [p.lieu.lon, p.lieu.lat], zoom: 13 } : {} }).then((c) => { if (mort || !c) return c?.detruit(); C = c; c.opacite = 55; if (!caler(p) && p.gpx) c.trace(p.gpx.segments); c.m.on('click', (e) => { if (!attente) return toast(T('Touchez d’abord la photo')); pts.push({ p: attente, gps: { lon: e.lngLat.lng, lat: e.lngLat.lat } }); attente = null; maj(); garde(); }); maj(); if (!b && !p.lieu && !reglages.vue) this.actions.ici(); }).catch(() => toast(T('La carte ne s’affiche pas sur cet appareil.')));
      return () => { mort = true; v.destroy(); l.destroy(); C?.detruit(); if (url) URL.revokeObjectURL(url); libere(img); }; } },

  verif: { onglet: 'plans', large: 1, html: avec((p) => { const pr = precision(p), l = (i, a, b, dr) => `<div class="lig serre"><span class="vert">${ic(i, 'f')}</span><span class="t"><b>${a}</b><small>${b}</small></span>${dr}</div>`, tr = p.gpx?.segments.length, t = tuilesDuPlan(p), trop = t && t.length > MAX_TUILES;
    return `${tete(T('Vérifier le plan'), { ret: 'plans' })}<div class="cote-pc"><div class="zone" id="zv"><span class="etiq">${esc(p.nom)}</span><div class="fl-a hd">${rond('layers', T('Calques'), { k: 'ombre', fait: 'calques:' + p.id })}</div>${OSM}</div><div class="panneau bord">
    ${l('my_location', T('Calage'), pr ? (pr.mauvais ? T('Écart d’environ {d}, à corriger', { d: distance(arrondi(pr.metres)) }) : T('Précis à environ {d}', { d: distance(arrondi(pr.metres)) })) : T('Précision inconnue avec 2 points'), btn(T('Corriger'), { k: 'txt', va: 'calage/' + p.id }))}
    ${tr ? l('route', T('Tracé GPX'), distance(p.gpx.distance), `<span class="lot">${btn(T('Corriger'), { k: 'txt', fait: 'corrige:' + p.id })}${btn(T('Retirer'), { k: 'txt', fait: 'gpx-retire' })}</span>`) : l(p.trait ? 'layers' : 'route', T('Sans GPX'), p.trait ? T('Trait détaché par l’IA, toujours net') : T('Facultatif'), p.trait ? btn(T('Remettre'), { k: 'txt', fait: 'gpx-remet' }) : btn(T('Ajouter'), { k: 'txt', fait: 'gpx-ajoute:' + p.id }))}
    ${p.trait && p.gpxIA && reglages.cleIA && enLigne() ? l('auto_awesome', T('Trait imprécis ?'), T('L’IA le relit de plus près, 1 demande'), btn(T('Relire'), { k: 'txt', fait: 'trait-relit' })) : ''}
    ${trop ? l('download_for_offline', T('Carte hors ligne'), T('Zone trop grande : choisissez-la dans Réglages'), '') : l('download_for_offline', T('Carte hors ligne'), t ? T('La zone du plan, environ {n} Mo', { n: enMo(t.length) }) : '', inter(p.horsLigne, T('Garder la carte hors ligne'), 'hl:' + p.id))}
    ${btn(T('Enregistrer'), { k: 'xl bloc haut-16', i: 'check', fait: 'enregistre' })}</div></div>`; }),
    apres(id, rend) { const p = P.plan(id); if (!p) return; if (!P.estCale(p)) { aller('calage/' + id, { remplace: true }); return; } let C, mort = false;
      creeCarte($('#zv'), { b: P.emprise(p) }).then(async (c) => { if (mort || !c) return c?.detruit(); C = c; carteVisible = c; await c.plan(p, { reglable: true }); }).catch(() => toast(T('La carte ne s’affiche pas sur cet appareil.')));
      this.actions = {
        'gpx-retire': async () => { const g = p.gpx, ia = p.gpxIA, e = p.edit; Object.assign(p, { gpx: null, edit: null, gpxRetire: true, gpxIA: ia }); await P.garde(p); rend(); toast(T('Tracé retiré'), [T('Annuler'), async () => { Object.assign(p, { gpx: g, edit: e, gpxRetire: false }); await P.garde(p); if (ici() === 'verif/' + id) rend(); }]); },
        'gpx-remet': async () => { Object.assign(p, { gpxIA: true, gpxRetire: false, edit: null }); P.majGpxIA(p); await P.garde(p); rend(); },
        'trait-relit': async () => { try { const t = await occupe(T('L’IA relit le trait…'), async () => relitTrait(p, await P.fichier(id, 'plan'))); if (!t.length) return toast(T('Le trait n’a pas été trouvé. Rien n’a changé.')); p.trait = t; P.majGpxIA(p); await P.garde(p); rend(); toast(T('Tracé relu')); } catch (e) { console.warn(e); toast(dit(e)); } },
        enregistre: async () => { p.fini = true; await P.garde(p); suisPlan(p); await repart('suivre/' + id); toast(T('Plan enregistré')); } };
      return () => { mort = true; if (carteVisible === C) carteVisible = null; C?.detruit(); }; } },
};

/* ---- calques, partagés avec l'écran de suivi ---- */
let carteVisible = null; export const montreSur = (c) => { carteVisible = c; };
export const actionsCalques = {
  calques: (id) => { const p = P.plan(id); if (!p) return; const k = reglages.calques, f = P.aPhoto(p) && P.estCale(p), l = [['papier', T('Plan papier'), f], ['carte', T('Carte autour du plan'), 1], ['trace', p.gpx ? T('Tracé') : T('Trait du plan'), p.gpx?.segments.length || (p.trait && f)], ['pois', T('Points d’intérêt'), p.gpx?.waypoints.length]].filter((x) => x[2]);
    feuille(`<div class="bloc-c">${l.map(([c, n]) => `<div class="lig"><span class="t"><b>${n}</b></span>${inter(k[c], n, 'cal:' + c)}</div>`).join('')}</div>${f ? `<div class="bloc-c" id="btransp" ${k.papier ? '' : 'hidden'}><b>${T('Transparence de la photo')}</b><label class="curseur"><span>${ic('map', 's')}${T('Carte')}</span><input type="range" min="0" max="100" value="${reglages.opacite}" id="opacite" aria-label="${T('Opacité de la photo')}"><span>${T('Photo')}${ic('image', 's')}</span></label></div>` : ''}`, T('Calques'));
    $('#opacite')?.addEventListener('input', (e) => { regle({ opacite: +e.target.value }); carteVisible?.regleOpacite(+e.target.value); }); },
  'b:cal': (c, on) => { regle({ calques: { ...reglages.calques, [c]: on } }); carteVisible?.calques(); const z = $('#btransp'); if (z) z.hidden = !reglages.calques.papier; },
};

/* ---- recherche d'un lieu, sans envoi à chaque lettre ---- */
export const vaLieu = (C, o) => (o.boite ? C.m.fitBounds([[o.boite[0], o.boite[3]], [o.boite[2], o.boite[1]]], { maxZoom: 15, padding: 20, duration: 600 }) : C.m.flyTo({ center: [o.lon, o.lat], zoom: 14, duration: 600 }));
export function feuilleLieu(sur) {
  feuille(`<form id="flieu"><div class="champ">${ic('search')}<input id="qlieu" type="search" enterkeyhint="search" autocomplete="off" autofocus placeholder="${T('Un lieu dans le monde')}" aria-label="${T('Chercher un lieu')}"></div><div style="margin:12px 0">${btn(T('Chercher'), { k: 'bloc', id: 'blieu' })}</div></form><div id="rlieu" aria-live="polite"></div>`, T('Chercher un lieu'));
  $('#blieu').onclick = () => $('#flieu').requestSubmit(); $('#flieu').onsubmit = (e) => { e.preventDefault(); resultats($('#qlieu').value, $('#rlieu'), (o) => { ferme(); sur(o); }); };
}
export async function resultats(q, z, sur, pres) {
  if (!q.trim()) return; z.innerHTML = `<p class="gris attente">${tourne}${T('Recherche…')}</p>`; let l; try { l = await chercheLieux(q.trim(), { pres }); } catch (e) { z.innerHTML = `<p class="gris">${dit(e)}</p>`; return; }
  z.innerHTML = l.length ? `<div class="bloc-c">${l.map((o, i) => `<button type="button" class="lig" data-r="${i}"><span class="t"><b>${esc(o.nom)}</b><small>${esc(o.detail)}</small></span>${ic('chevron_right')}</button>`).join('')}</div>` : `<p class="gris">${T('Aucun lieu trouvé.')}</p>`; $$('[data-r]', z).forEach((b) => { b.onclick = () => sur(l[b.dataset.r]); });
}
