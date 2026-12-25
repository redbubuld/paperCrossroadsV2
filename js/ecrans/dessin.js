/** Dessiner et corriger un tracé : éditeur sur ordinateur, correction sur téléphone, PDF. */
import { T, distance, altitudeTxt } from '../langues.js';
import * as P from '../plans.js';
import { reglages, regle } from '../base.js';
import { aller, renomme, ici } from '../chemin.js';
import { btn, rond, tete, ic, esc, vide, pc, enLigne, tourne, inter, $, $$, feuille, ferme, toast, occupe, dit, OSM, relief, bornes, telecharge, P as VIO } from '../ui.js';
import { creeCarte } from '../carte.js';
import { types, typePoi } from '../pois.js';
import { copie, vide as traceVide, depuisGpx, versGpx, plusProche, insere, retire, droit, avancement, profil } from '../calc/trace.js';
import { chemin, remplitAltitudes } from '../services.js';
import { currentPosition } from '../capteurs.js';
import { suisPlan } from '../horsligne.js';
import { blobGpx, nomFichier } from '../archive.js';
import { faisPdf, dessinePage } from '../pdf.js';
import { resultats, vaLieu, montreSur as montre } from './creation.js';

/**
 * Tracé modifiable posé sur une carte.
 * o.ajoute : un clic ailleurs que sur le tracé prolonge le parcours. o.sur(trace) : appelé à chaque changement.
 */
function monteEditeur(C, depart, o) {
  const m = C.m, passe = []; let t = depart, points = [], pose = null, mort = false;
  const modeDroit = () => reglages.droit || !enLigne();
  const lignes = () => t.troncons.filter((x) => !x.attend).map((x) => x.pts);
  function dessine() {
    if (mort) return; C.trace(lignes()); C.attente(t.troncons.filter((x) => x.attend).map((x) => x.pts));
    points.forEach((x) => x.remove()); points = t.points.map((q, i) => {
      const e = document.createElement('button'); e.className = 'pt' + (i === 0 ? ' debut' : i === t.points.length - 1 ? ' fin' : ''); e.setAttribute('aria-label', T('Point {n} du tracé', { n: i + 1 })); let glisse = false;
      const k = new C.gl.Marker({ element: e, draggable: true }).setLngLat(q).addTo(m);
      k.on('dragstart', () => { glisse = true; avant(); }); k.on('drag', () => { const g = k.getLngLat(); C.attente([[t.points[i - 1], [g.lng, g.lat]], [[g.lng, g.lat], t.points[i + 1]]].filter((l) => l[0] && l[1])); });
      k.on('dragend', () => { const g = k.getLngLat(); t.points[i] = [g.lng, g.lat]; for (const j of [i - 1, i]) if (t.troncons[j]) refait(j); dessine(); dis(); });
      e.addEventListener('click', (x) => { x.stopPropagation(); if (glisse) { glisse = false; return; } menuPoint(i, k); }); return k;
    });
    aere(); C.pois(t.pois, { clic: menuPoi });
  }
  /* De loin, les points se toucheraient : on n'en montre qu'une partie, tous reviennent en zoomant. */
  function aere() { const min = innerWidth < 900 ? 38 : 20, vus = [], bout = (i) => i === 0 || i === points.length - 1; for (const i of [0, points.length - 1, ...points.keys()]) { const k = points[i]; if (!k || (bout(i) && vus.some((v) => v.i === i))) continue; const q = m.project(k.getLngLat()), ok = bout(i) || !vus.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < min); k.getElement().hidden = !ok; if (ok) vus.push({ i, x: q.x, y: q.y }); } }
  let bulle = null; const fermeBulle = () => { bulle?.remove(); bulle = null; };
  const ouvreBulle = (lieu, titre, sur) => { fermeBulle(); const d = document.createElement('div'); d.innerHTML = `<b>${esc(titre)}</b>${btn(T('Retirer'), { k: 'clair', i: 'delete' })}`; $('button', d).onclick = () => { fermeBulle(); sur(); }; bulle = new C.gl.Popup({ closeButton: false, offset: 16 }).setLngLat(lieu).setDOMContent(d).addTo(m); };
  const menuPoint = (i, k) => ouvreBulle(k.getLngLat(), T('Point {n} du tracé', { n: i + 1 }), () => { avant(); const j = retire(t, i); if (j >= 0) refait(j); dessine(); dis(); });
  const menuPoi = (i) => { const w = t.pois[i]; ouvreBulle([w.lon, w.lat], w.name || typePoi(w).nom, () => { avant(); t.pois.splice(i, 1); dessine(); dis(); }); };
  const avant = () => { passe.push(copie(t)); if (passe.length > 80) passe.shift(); };
  const dis = () => { if (!mort) o.sur(t); };
  /* Un tronçon recalculé est remplacé quand la réponse arrive ; s'il a disparu entre-temps, elle est ignorée. */
  function refait(j) { const x = { ...droit(t.points[j], t.points[j + 1]), mode: modeDroit() ? 'droit' : 'chemin' }; if (x.mode === 'chemin') x.attend = true; t.troncons[j] = x; calcule(x); }
  async function calcule(x) {
    const a = x.pts[0], b = x.pts.at(-1), present = () => !mort && t.troncons.includes(x);
    if (x.mode === 'chemin') { try { const l = await chemin(a, b); if (!present()) return; x.pts = l; delete x.attend; } catch (e) { if (!present()) return; x.mode = 'droit'; delete x.attend; toast(e.code === 'chemin' ? T('Aucun chemin trouvé ici : ligne droite.') : T('Le calcul des chemins ne répond pas : ligne droite.')); } dessine(); dis(); }
    if (enLigne() && x.pts.some((p) => p[2] == null)) { try { const l = await remplitAltitudes(x.pts); if (!present()) return; x.pts = l; C.trace(lignes()); dis(); } catch { /* sans altitude, le tracé reste bon */ } }
  }
  const clic = (e) => {
    if (bulle) return fermeBulle(); const { lng, lat } = e.lngLat;
    if (pose) { avant(); t.pois.push({ lon: lng, lat, name: pose.nom, type: pose.type }); pose = null; o.surPose?.(false); dessine(); dis(); return; }
    const p = plusProche(t, lng, lat); if (p.pt) { const s = m.project([p.pt[0], p.pt[1]]); if (Math.hypot(s.x - e.point.x, s.y - e.point.y) < (o.ajoute ? 9 : 22) && !t.troncons[p.i].attend) { avant(); insere(t, p); dessine(); dis(); return; } }
    if (!o.ajoute) return; avant(); t.points.push([lng, lat]); const n = t.points.length; if (n > 1) refait(n - 2); dessine(); dis();
  };
  m.on('click', clic); m.on('dragstart', fermeBulle); m.on('zoomend', aere); dessine(); t.troncons.filter((x) => x.attend).forEach(calcule);
  return { trace: () => t, annule: () => { if (pose) { pose = null; o.surPose?.(false); return; } const a = passe.pop(); if (!a) return toast(T('Rien à annuler')); fermeBulle(); t = a; dessine(); t.troncons.filter((x) => x.attend).forEach(calcule); dis(); }, posePoi: (x) => { pose = x; o.surPose?.(true); }, detruit: () => { mort = true; } };
}
const edition = (p) => { if (p.edit) return copie(p.edit); return p.gpx ? depuisGpx(p.gpx) : traceVide(); };
/** Range le tracé dans le plan. Un tracé touché à la main n'est plus jamais remplacé par l'IA. */
async function garde(p, t) { const g = versGpx(t, p.nom); p.gpx = g.segments.length || g.waypoints.length ? g : null; p.edit = p.gpx ? copie(t) : null; p.gpxIA = false; p.gpxRetire = false; await P.garde(p); }
const plusTard = (f, ms) => { let k = null, a; const g = (...x) => { a = x; clearTimeout(k); k = setTimeout(() => { k = null; f(...a); }, ms); }; g.vite = () => { if (k) { clearTimeout(k); k = null; return f(...a); } }; return g; };

const listePois = (t) => (t.pois || []).map((w) => { const y = typePoi(w); return `<div class="lig court"><span class="poi" style="--c:${y.couleur}">${ic(y.icone, 'f')}</span><span class="t"><b>${esc(w.name || y.nom)}</b></span><small>${t.troncons.length ? distance(avancement({ segments: t.troncons.map((x) => x.pts) }, w.lon, w.lat)) : ''}</small></div>`; }).join('') || `<p class="gris petit">${T('Aucun pour l’instant.')}</p>`;
let pdf = { format: 'A4', sens: 'portrait', profil: true, pois: true };

export default {
  trace: { onglet: 'plans', large: 1, html: (id) => { const p = P.plan(id); return `${tete(T('Corriger le tracé'), { ret: 'plans', dr: rond('undo', T('Annuler'), { fait: 'trace-annule' }) })}<div class="zone" id="zt"><div class="fl-a hd">${rond('layers', T('Calques'), { k: 'ombre', fait: 'calques:' + id })}</div>${OSM}</div><div class="panneau bord"><div class="gros" id="dist">${p?.gpx ? distance(p.gpx.distance) : ''}</div><p class="gris petit" style="margin-bottom:12px">${T('Glissez un point pour le déplacer. Touchez le tracé pour en ajouter un.')}</p>${btn(T('Terminer'), { k: 'xl bloc', fait: 'retour:plans' })}</div>`; },
    apres(id) { const p = P.plan(id); if (!p?.gpx) { aller('plans'); return; } let C, E2, mort = false; const g = plusTard((t) => garde(p, t), 400);
      creeCarte($('#zt'), { b: p.gpx.bbox }).then(async (c) => { if (mort || !c) return c?.detruit(); C = c; await c.plan(p, { reglable: true }); if (mort) return; montre(c); E2 = monteEditeur(c, edition(p), { sur: (t) => { $('#dist').textContent = distance(versGpx(t, p.nom).distance); g(t); } }); }).catch(() => toast(T('La carte ne s’affiche pas sur cet appareil.')));
      this.actions = { 'trace-annule': () => E2?.annule() }; return () => { mort = true; montre(null); E2?.detruit(); C?.detruit(); Promise.resolve(g.vite()).then(() => suisPlan(p)); }; } },

  editeur: { onglet: 'editeur', large: 1, html: (id) => {
    if (!pc()) return `${tete(T('Éditeur'), { ret: 'plans' })}${vide('computer', VIO, T('À ouvrir sur un ordinateur'), T('L’éditeur a besoin d’un grand écran. Ouvrez la même adresse sur votre PC, sans compte ni installation.'), btn(T('Copier l’adresse'), { fait: 'copie-adresse' }))}`;
    const p = id && P.plan(id), hl = !enLigne(), dr = reglages.droit || hl; return `<div class="edit"><aside><div class="tete"><h1 id="ntitre">${p ? esc(p.nom) : T('Nouveau tracé')}</h1>${rond('add', T('Nouveau tracé'), { fait: 'editeur-neuf' })}</div><div class="defile">
    <label class="l" for="nomt">${T('Nom')}</label><div class="champ"><input id="nomt" value="${p ? esc(p.nom) : ''}" maxlength="120" placeholder="${T('Ex. Trail des crêtes')}" autocomplete="off"></div>
    <span class="l">${T('Entre deux points')}</span><div class="seg"><button class="${dr ? '' : 'on'}" aria-pressed="${!dr}" data-fait="droit:" ${hl ? 'disabled' : ''}>${T('Suivre les chemins')}</button><button class="${dr ? 'on' : ''}" aria-pressed="${dr}" data-fait="droit:oui">${T('Ligne droite')}</button></div>${hl ? `<p class="gris petit" style="margin-top:6px">${T('Suivre les chemins demande le réseau.')}</p>` : ''}
    <div class="chiffres trois-c"><div><b id="ekm">–</b><small>${T('longueur')}</small></div><div><b id="emo">–</b><small>${T('montée')}</small></div><div><b id="ept">0</b><small>${T('points')}</small></div></div>
    <span class="l">${T('Points d’intérêt')}</span><div id="lpois"></div></div>
    <p class="gris petit" id="garde"></p><div class="actions" id="sorties">${btn('PDF', { k: 'clair', i: 'picture_as_pdf', fait: 'editeur-pdf', non: 1 })}${btn('GPX', { i: 'download', fait: 'editeur-gpx', non: 1 })}</div></aside>
    <div class="milieu"><div class="zone" id="ze"><div class="fl-a outils">${rond('add_circle', T('Ajouter un point d’intérêt'), { k: 'nu', fait: 'poi', id: 'opoi' })}${rond('undo', T('Annuler'), { k: 'nu', fait: 'trace-annule' })}${rond('upload_file', T('Ouvrir un GPX'), { k: 'nu', fait: 'recois-fichier' })}${rond('my_location', T('Me centrer'), { k: 'nu', fait: 'ici' })}${p && P.aPhoto(p) ? rond('layers', T('Calques'), { k: 'nu', fait: 'calques:' + id }) : ''}</div>
    <div class="fl-a recherche"><form id="fl"><label class="champ">${ic('search')}<input id="lieu" type="search" enterkeyhint="search" autocomplete="off" placeholder="${hl ? T('Recherche indisponible hors ligne') : T('Un lieu dans le monde, puis Entrée')}" aria-label="${T('Chercher un lieu')}" ${hl ? 'disabled' : ''}></label></form><div id="rl"></div></div>
    <span class="etiq centre-z" id="aide">${ic('touch_app')}${T('Cliquez sur la carte pour placer le départ')}</span>${OSM}</div>
    <div class="relief"><div class="gris petit entre"><b>${T('Altitude')}</b><span id="alt"></span></div><div id="prof"></div></div></div></div>`; },
    apres(id, rend) { if (!pc()) { this.actions = { 'copie-adresse': () => navigator.clipboard.writeText(location.href.split('#')[0]).then(() => toast(T('Adresse copiée')), () => toast(location.href.split('#')[0])) }; return; }
      if (id && !P.plan(id)) { renomme('editeur'); regle({ dernier: null }); return rend(); }
      let p = id ? P.plan(id) : null, C, E2, mort = false, t = p ? edition(p) : traceVide(); if (p) regle({ dernier: p.id });
      const g = plusTard(async (x) => { if (!p) { if (x.points.length < 2) return; p = await P.cree({ nom: $('#nomt')?.value.trim() || T('Nouveau tracé'), fini: true }); regle({ dernier: p.id }); if (!mort) { $('#ntitre').textContent = p.nom; renomme('editeur/' + p.id); } } await garde(p, x); if (!mort) etat(); }, 250);
      const etat = () => { const n = t.points.length; $('#garde').textContent = !p ? T('Le tracé est gardé dès le deuxième point.') : reglages.drive ? T('Enregistré dans Mes plans et dans votre Drive.') : T('Enregistré sur cet ordinateur. Pour le téléphone : fichier GPX, ou Google Drive.'); $$('#sorties button').forEach((b) => { b.disabled = n < 2 || t.troncons.some((x) => x.attend); }); };
      const chiffres = () => { if (mort) return; const x = versGpx(t, ''), n = t.points.length, pr = profil(x); $('#ekm').textContent = n > 1 ? distance(x.distance) : '–'; $('#emo').textContent = x.ascent != null && n > 1 ? altitudeTxt(x.ascent) : '–'; $('#ept').textContent = n; $('#prof').innerHTML = relief(pr, 80); $('#alt').textContent = pr ? bornes(pr).map(altitudeTxt).join(' – ') : ''; $('#lpois').innerHTML = listePois(t); $('#aide').hidden = n > 0 || t.pois.length > 0; etat(); };
      const suiteNom = plusTard(async () => { const n = $('#nomt')?.value.trim(); if (p && n && n !== p.nom) { p.nom = P.nomUnique(n, p.id); await P.garde(p); suisPlan(p); } }, 500); $('#nomt').addEventListener('input', (e) => { $('#ntitre').textContent = e.target.value.trim() || T('Nouveau tracé'); suiteNom(); });
      creeCarte($('#ze'), { b: p && P.emprise(p) }).then(async (c) => { if (mort || !c) return c?.detruit(); C = c; if (p && P.aPhoto(p)) { await c.plan(p, { reglable: true }); if (mort) return; montre(c); } c.m.getCanvas().style.cursor = 'crosshair'; E2 = monteEditeur(c, t, { ajoute: true, sur: (x) => { t = x; chiffres(); g(x); }, surPose: (on) => { $('#opoi').classList.toggle('actif', on); if (on) toast(T('Cliquez à l’endroit voulu sur la carte')); } }); chiffres(); }).catch((e) => { console.warn(e); toast(T('La carte ne s’affiche pas sur cet appareil.')); });
      chiffres(); $('#fl').onsubmit = (e) => { e.preventDefault(); const c = C?.m.getCenter(); resultats($('#lieu').value, $('#rl'), (o) => { $('#rl').innerHTML = ''; if (C) vaLieu(C, o); }, c && C.m.getZoom() > 7 ? { lon: c.lng, lat: c.lat } : null); };
      this.actions = {
        'trace-annule': () => E2?.annule(), 'editeur-neuf': async () => { await g.vite(); regle({ dernier: null }); if (ici() === 'editeur') rend(); else await aller('editeur', { remplace: true }); },
        droit: (v, b) => { regle({ droit: !!v }); $$('button', b.parentElement).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); },
        ici: async () => { const c = await currentPosition(); if (mort || !C) return; if (!c) return toast(T('Position pas encore connue')); C.position(c); C.m.flyTo({ center: [c.longitude, c.latitude], zoom: 14, duration: 500 }); },
        poi: () => { feuille(`<div class="puces" id="tpoi" role="radiogroup" style="margin-bottom:16px">${types().map((y, k) => `<button type="button" role="radio" aria-checked="${k === 2}" class="puce ${k === 2 ? 'on' : ''}" data-t="${y.id}"><span class="poi" style="--c:${y.couleur}">${ic(y.icone, 'f')}</span>${y.nom}</button>`).join('')}</div><div class="champ" style="margin-bottom:14px"><input id="poin" maxlength="120" aria-label="${T('Nom du point')}" placeholder="${T('Nom du point, facultatif')}" autocomplete="off"></div>${btn(T('Placer sur la carte'), { k: 'xl bloc', id: 'poiok' })}`, T('Point d’intérêt'));
          $$('#tpoi .puce').forEach((b) => { b.onclick = () => $$('#tpoi .puce').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); }); $('#poiok').onclick = () => { const x = { type: $('#tpoi .on').dataset.t, nom: $('#poin').value.trim() }; ferme(); E2?.posePoi(x); }; $('#poin').onkeydown = (e) => { if (e.key === 'Enter') $('#poiok').click(); }; },
        'editeur-pdf': async () => { await g.vite(); if (p) await aller('pdf/' + p.id); }, 'editeur-gpx': async () => { await g.vite(); if (p) telecharge(blobGpx(p), nomFichier(p.nom) + '.gpx'); } };
      return () => { mort = true; montre(null); E2?.detruit(); C?.detruit(); suiteNom.vite(); Promise.resolve(g.vite()).then(() => p && suisPlan(p)); }; } },

  pdf: { onglet: 'plans', large: 1, html: (id) => { const p = P.plan(id), s = (k, l) => `<div class="seg" style="margin:6px 0 14px">${l.map(([v, n]) => `<button type="button" class="${pdf[k] === v ? 'on' : ''}" aria-pressed="${pdf[k] === v}" data-fait="pdf:${k}:${v}">${n}</button>`).join('')}</div>`; if (!p?.gpx) return tete(T('Exporter en PDF'), { ret: 'plans' });
    return `${tete(T('Exporter en PDF'), { ret: 'plans' })}<div class="defile"><div class="page-pdf"><div id="apercu" class="${pdf.sens}"><p class="gris attente">${tourne}${T('Aperçu…')}</p></div><div class="col-pdf"><div class="bloc-c"><span class="petit gris">${T('Format')}</span>${s('format', [['A4', 'A4'], ['A3', 'A3']])}<span class="petit gris">${T('Sens')}</span>${s('sens', [['portrait', T('Portrait')], ['paysage', T('Paysage')]])}${profil(p.gpx) ? `<div class="lig"><span class="t"><b>${T('Profil d’altitude')}</b></span>${inter(pdf.profil, T('Profil d’altitude'), 'pdf:profil')}</div>` : ''}${p.gpx.waypoints.length ? `<div class="lig"><span class="t"><b>${T('Points d’intérêt')}</b></span>${inter(pdf.pois, T('Points d’intérêt'), 'pdf:pois')}</div>` : ''}${btn(T('Télécharger le PDF'), { k: 'xl bloc', i: 'download', fait: 'pdf-fait' })}</div></div></div></div>`; },
    apres(id, rend) { const p = P.plan(id); if (!p?.gpx) return; let mort = false; dessinePage(p, pdf, 90).then((c) => { if (!mort) $('#apercu')?.replaceChildren(c); }).catch((e) => { console.warn(e); if (!mort) toast(dit(e)); });
      this.actions = { pdf: (k, b, r, v) => { pdf = { ...pdf, [k]: v }; rend(); }, 'b:pdf': (k, on) => { pdf = { ...pdf, [k]: on }; rend(); }, 'pdf-fait': async () => { try { telecharge(await occupe(T('Préparation du PDF…'), () => faisPdf(p, pdf)), nomFichier(p.nom) + '.pdf'); } catch (e) { console.warn(e); toast(dit(e)); } } }; return () => { mort = true; }; } },
};
