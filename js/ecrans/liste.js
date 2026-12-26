/** Mes plans, nouveau plan, fichier reçu, actions sur un plan. */
import { T, distance, quand, langue } from '../langues.js';
import * as P from '../plans.js';
import * as drive from '../drive.js';
import { reglages, regle, note } from '../base.js';
import { aller, repart, dansPile, ecran } from '../chemin.js';
import { btn, rond, tete, ic, past, lig, avis, esc, vide, pc, android, enLigne, MOTIF, $, $$, V, O, B, P as VIO, R, E, feuille, ferme, toast, occupe, choisitFichier, IMAGES, dessinTrace, partage, dit, inter } from '../ui.js';
import { litPhoto, libere } from '../images.js';
import { retiens } from '../place.js';
import { estPdf, ouvrePdf, pageEnImage } from '../pdfplan.js';
import { archivePlan, blobGpx, kmz, lisArchive, recoit, nomFichier, reprend } from '../archive.js';
import { isGpxText, parseGpx, haversine } from '../calc/gpx.js';
import { inverseGpx, inverseTrace } from '../calc/trace.js';
import { dernierePosition, currentPosition } from '../capteurs.js';
import { nomsAutour } from '../lieux.js';
import { suisPlan, supprime as supprimeZone } from '../horsligne.js';
import { lance, feuilleLieu } from './creation.js';

const etatTxt = (p) => (P.etape(p) === 'navigation' ? '' : P.estCale(p) && P.aPhoto(p) && p.taille ? T('À vérifier') : T('Calage à finir'));
/** Ouvre un plan là où il en est. */
export const routePlan = (p) => { const e = P.etape(p); return `${e === 'navigation' ? 'suivre' : e}/${p.id}`; };

export function bandeau() {
  if (!enLigne()) return avis('cloud_off', T('Hors ligne. Vos plans restent utilisables.')); if (!drive.connecte()) return ''; const s = drive.statut.etat;
  if (s === 'plein') return avis('sync_problem', T('Votre Google Drive est plein. Vos plans sont bien sur cet appareil.'), 'err', `<button data-fait="drive-essai">${T('Réessayer')}</button>`);
  if (s === 'echec' || s === 'api') return avis('sync_problem', T('La sauvegarde Google Drive a échoué. Vos plans sont bien sur cet appareil.'), 'err', `<button data-fait="drive-essai">${T('Réessayer')}</button>`);
  if (s === 'pause') return avis('cloud_sync', T('Sauvegarde Drive en pause.'), '', `<button data-fait="drive-reprend">${T('Reprendre')}</button>`); return '';
}
const loinDe = (p, m) => { const b = m && P.emprise(p); return b ? haversine([m.longitude, m.latitude], [Math.min(b[2], Math.max(b[0], m.longitude)), Math.min(b[3], Math.max(b[1], m.latitude))]) : null; };
const TRIS = () => [['recent', T('Récents')], ['pres', T('Près de moi')], ['nom', T('Par nom')]];
const carte = (p, u, loin) => { const e = etatTxt(p), z = p.gpx?.segments.length;
  return `<article class="plan" style="--c:${p.couleur}" data-id="${p.id}">${MOTIF}<div class="haut"><div><small>${quand(p.modif)}</small><b><a href="#/${routePlan(p)}" data-va="${routePlan(p)}">${esc(p.nom)}</a></b></div>${rond('more_vert', T('Actions'), { fait: 'menu:' + p.id })}</div>${u || z ? `<div class="mini">${u ? `<img src="${u}" alt="">` : dessinTrace(p.gpx)}</div>` : ''}<div class="bas">${z ? `<span class="et j">${ic('route')}${distance(p.gpx.distance)}</span>` : ''}${e ? `<span class="et j">${ic('edit')}${e}</span>` : ''}${loin != null ? `<span class="et">${ic('near_me')}${loin < 50 ? T('Ici') : T('À {d}', { d: distance(loin) })}</span>` : ''}${P.aPhoto(p) ? `<span class="et">${ic('map')}${T('Papier')}</span>` : ''}</div></article>`; };

/* le nom tapé survit si le téléphone recharge la page pendant la prise de photo */
let nom = note('nom') || '', zone = note('zone'), recu = null, cherche = '', image = null;
/** Un PDF devient l'image de la page choisie ; une image passe telle quelle. null si on referme sans choisir. */
async function enImage(f) {
  if (!(await estPdf(f))) return f; const d = await occupe(T('Ouverture du PDF…'), () => ouvrePdf(f)); let n = 1;
  try {
    if (d.pages > 1) { n = await choisitPage(d); if (!n) return null; }
    const g = await occupe(T('Lecture de la page…'), () => pageEnImage(d, n, f.name)); g.plat = true; if (!nom.trim()) nom = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120); return g;
  } finally { d.ferme(); }
}
/** Vignettes des pages, dessinées au fur et à mesure qu'on descend. */
function choisitPage(d) {
  return new Promise((ok) => {
    const z = feuille(`<div class="pages">${Array.from({ length: d.pages }, (_, i) => `<button type="button" data-p="${i + 1}" aria-label="${T('Page {n}', { n: i + 1 })}"><span></span><b>${i + 1}</b></button>`).join('')}</div>`, T('Quelle page est le plan ?')); let file = Promise.resolve(), fini = false;
    const fin = (n) => { if (fini) return; fini = true; oeil.disconnect(); garde.disconnect(); file.finally(() => ok(n)); };
    const oeil = new IntersectionObserver((l) => l.filter((e) => e.isIntersecting).forEach(({ target: b }) => { oeil.unobserve(b); file = file.then(async () => { if (fini) return; const c = await d.page(+b.dataset.p, 420), i = new Image(); i.alt = ''; i.src = c.toDataURL('image/jpeg', .8); libere(c); $('span', b).replaceChildren(i); }).catch(() => {}); }), { root: z, rootMargin: '300px' });
    const garde = new MutationObserver(() => { if (!z.isConnected) fin(0); }); garde.observe($('#dessus'), { childList: true }); $$('[data-p]', z).forEach((b) => { oeil.observe(b); b.onclick = () => { fin(+b.dataset.p); ferme(); }; });
  });
}
/** Photo choisie : le plan est gardé tout de suite, puis préparé. */
async function photoPour(f, p) {
  try {
    const plat = f.plat, l = await occupe(T('Lecture de la photo…'), () => litPhoto(f, { plat })), o = { photo: l.photo, coins: l.coins, coinsTrouves: l.trouves, coinsMain: false, quarts: 0, taille: null, points: [], blancs: null, courbe: null, couleurs: false, lieu: l.gps, fini: false, seulVu: false };
    if (p) { const b = P.emprise(p); if (b) p.zone = { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, nom: '' }; /* nouvelle photo du même plan : on sait déjà où il est */ delete p.trait; delete p.gpxIA; Object.assign(p, o); await P.gardeFichier(p.id, 'photo', l.blob); await P.gardeFichier(p.id, 'mini', l.mini); await P.garde(p); } else { const id = crypto.randomUUID(); await P.gardeFichier(id, 'photo', l.blob); await P.gardeFichier(id, 'mini', l.mini); p = await P.cree({ ...o, id, nom: nom.trim() || nomAuto(), zone: zone || positionAuto() }); navigator.storage?.persist?.().catch(() => {}); }
    retiens(p.id, l.fine); nom = ''; zone = null; note('nom', null); note('zone', null); image = null; if (reglages.cleIA && enLigne()) { lance(p); await repart('auto/' + p.id); } else await repart('coins/' + p.id); if (plat) toast(T('Page ouverte. Gardez seulement la carte, ou toute la page.'));
  } catch (e) { console.warn(e); toast(dit(e)); }
}
export async function lisFichier(f) {
  if (!f) return null; const b = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if (b[0] === 0x50 && b[1] === 0x4b) { const l = await lisArchive(f); return l.length ? { genre: 'plan', liste: l } : null; }
  if (f.size > 30e6) return null; const t = await f.text(); if (!isGpxText(t)) return null; const g = parseGpx(t); return g.segments.length || g.waypoints.length ? { genre: 'gpx', gpx: g, nom: g.name || f.name.replace(/\.gpx$/i, '') } : null;
}
const estImage = (f) => /^image\/|\/pdf$/.test(f.type) || /\.(jpe?g|png|webp|hei[cf]|pdf)$/i.test(f.name);
export async function recoisFichier(f) { if (estImage(f) || await estPdf(f).catch(() => false)) { let g; try { g = await enImage(f); } catch (e) { console.warn(e); return toast(dit(e)); } if (!g) return; image = g; await (ecran() === 'nouveau' ? repart('nouveau') : aller('nouveau')); return; } try { recu = await occupe(T('Lecture du fichier…'), () => lisFichier(f)); } catch (e) { console.warn(e); recu = null; } recu ??= { genre: 'rate' }; await aller('recu'); }
/* Android n'ouvre la photothèque que si on lui demande des images et rien d'autre ; iOS propose déjà les trois choix */
const choix = (id) => android ? `<div class="cote-a-cote">${btn(T('Photothèque'), { k: 'xl clair', i: 'photo_library', fait: 'photo-galerie' + id })}${btn(T('Fichier ou PDF'), { k: 'xl clair', i: 'folder_open', fait: 'photo-choisit' + id })}</div>` : btn(image && !id ? T('Une autre image') : T('Choisir une image ou un PDF'), { k: 'xl bloc' + (pc() && (id || !image) ? '' : ' clair'), i: 'photo_library', fait: 'photo-choisit' + id });
const metZone = (z) => { zone = z; note('zone', z); };
/* Où est le plan : ma position, sauf si une ville est choisie. `moi` : { lon, lat, nom } dès que le GPS répond ; `etatMoi` : cherche, ok ou rate. */
let moi = null, etatMoi = null;
const texteOu = () => (zone ? esc(zone.nom || T('Ma position')) : etatMoi === 'ok' ? (moi.nom ? T('Près de {n}', { n: esc(moi.nom) }) : T('Position trouvée')) : etatMoi === 'rate' ? T('Position indisponible. Choisissez une ville, ou continuez sans.') : T('Recherche du GPS…'));
const blocZone = () => `<div class="bloc-c" id="ou"><b>${T('Où est ce plan ?')}</b><div class="seg haut-8"><button type="button" class="${zone ? '' : 'on'}" aria-pressed="${!zone}" data-fait="zone-ici">${ic('my_location', 's')}${T('Ma position')}</button><button type="button" class="${zone ? 'on' : ''}" aria-pressed="${!!zone}" data-fait="zone-lieu">${ic('search', 's')}${T('Une ville')}</button></div><p class="ou-dit ${!zone && etatMoi === 'rate' ? 'gris' : ''}" aria-live="polite">${!zone && etatMoi === 'cherche' ? '<span class="tourne"></span>' : ''}<span>${texteOu()}</span></p></div>`;
const redessineOu = () => { const z = $('#ou'); if (z) z.outerHTML = blocZone(); const i = $('#nomp'); if (i) i.placeholder = nomAuto(); };
async function chercheMoi() {
  if (etatMoi === 'cherche') return; const d = dernierePosition(); if (etatMoi === 'ok' && d && haversine([d.longitude, d.latitude], [moi.lon, moi.lat]) < 500) return;
  etatMoi = 'cherche'; redessineOu(); const c = await currentPosition({ timeout: 15000 }); if (!c) { etatMoi = 'rate'; return redessineOu(); }
  moi = { lon: c.longitude, lat: c.latitude, nom: '' }; etatMoi = 'ok'; redessineOu();
  const v = moi, l = await nomsAutour(v.lon, v.lat).catch(() => []); let m = 15000; for (const q of l) { const e = haversine([v.lon, v.lat], [q.lon, q.lat]); if (e < m) { m = e; v.nom = q.nom; } } if (moi === v && v.nom) redessineOu();
}
/* le plan se nomme tout seul si on ne tape rien */
const positionAuto = () => { const d = dernierePosition(); return moi ? { ...moi, auto: true } : d ? { lon: d.longitude, lat: d.latitude, nom: '', auto: true } : null; };
const nomAuto = () => { const d = new Date().toLocaleDateString(langue(), { day: 'numeric', month: 'long' }); return zone?.nom ? `${zone.nom}, ${d}` : T('Plan du {d}', { d }); };
export const FICHIERS = '.gpx,.zip,application/gpx+xml,application/zip,application/octet-stream,text/xml,application/xml';

const surPlan = (id, f) => { const p = P.plan(id); if (p) return f(p); ferme(); };
/* après une action faite depuis une feuille, on refait l'écran d'où elle vient */
export const actionsPlan = {
  menu: (id) => surPlan(id, (p) => {
    const cale = P.aPhoto(p) && P.estCale(p), tr = p.gpx?.segments.length;
    feuille(`<div class="bloc-c">${p.gpx || cale ? lig('share', V, T('Partager'), '', '', { fait: 'partager:' + id }) : ''}${tr ? lig('route', O, T('Corriger le tracé'), distance(p.gpx.distance), '', { fait: 'corrige:' + id }) : lig('route', O, T('Ajouter un tracé GPX'), '', '', { fait: 'gpx-ajoute:' + id })}${tr && pc() ? lig('picture_as_pdf', B, T('Exporter en PDF'), '', '', { va: 'pdf/' + id }) : ''}${tr ? lig('swap_horiz', O, T('Inverser le sens'), T('Le départ devient l’arrivée'), '', { fait: 'inverse:' + id }) : ''}${P.aPhoto(p) && p.taille ? lig('my_location', B, cale ? T('Corriger le calage') : T('Finir le calage'), '', '', { va: 'calage/' + id }) : ''}${lig('add_a_photo', E, P.aPhoto(p) ? T('Changer la photo') : T('Ajouter un plan papier'), '', '', { fait: 'photo-change:' + id })}${P.aPhoto(p) && reglages.cleIA && enLigne() ? lig('auto_awesome', VIO, T('Corriger la photo avec l’IA'), T('Cadrage, perspective, gondolement et couleurs'), '', { fait: 'relire:' + id }) : ''}${lig('edit', E, T('Renommer'), '', '', { fait: 'renommer:' + id })}${lig('delete', R, T('Supprimer'), T('Récupérable pendant {n} jours', { n: P.JOURS_CORBEILLE }), '', { fait: 'jette:' + id })}</div>`, p.nom); }),
  partager: (id) => surPlan(id, (p) => { const cale = P.aPhoto(p) && P.estCale(p); feuille(`<div class="bloc-c">${cale || P.aPhoto(p) ? lig('map', V, T('Le plan complet'), p.gpx ? T('Archive : photo, coordonnées et GPX') : T('Archive : photo et coordonnées'), '', { fait: 'envoie-plan:' + id }) : ''}${p.gpx ? lig('route', O, T('Le tracé GPX'), T('Pour une montre ou une autre app'), '', { fait: 'envoie-gpx:' + id }) : ''}${cale ? lig('layers', B, T('Le plan posé sur la carte (KMZ)'), T('Pour Google Earth ou un GPS Garmin'), '', { fait: 'envoie-kmz:' + id }) : ''}</div><p class="gris petit">${pc() ? T('Le fichier arrive dans vos téléchargements.') : T('Le fichier part par WhatsApp, e-mail ou l’app de votre choix.')}</p>`, T('Partager')); }),
  'envoie-plan': (id) => surPlan(id, async (p) => { ferme(); await partage(await occupe(T('Préparation du fichier…'), () => archivePlan(p)), nomFichier(p.nom) + '.zip'); }),
  'envoie-gpx': (id) => surPlan(id, async (p) => { ferme(); await partage(blobGpx(p), nomFichier(p.nom) + '.gpx'); }),
  'envoie-kmz': (id) => surPlan(id, async (p) => { ferme(); await partage(await occupe(T('Préparation du fichier…'), () => kmz(p)), nomFichier(p.nom) + '.kmz'); }),
  inverse: (id, e, rend) => surPlan(id, async (p) => { ferme(); p.gpx = inverseGpx(p.gpx); if (p.edit) p.edit = inverseTrace(p.edit); await P.garde(p); rend(); toast(T('Sens inversé')); }),
  corrige: (id) => { ferme(); return aller((pc() ? 'editeur/' : 'trace/') + id); },
  'gpx-ajoute': (id, e, rend) => surPlan(id, async (p) => { ferme(); const f = await choisitFichier(FICHIERS); if (!f) return; const r = await lisFichier(f).catch(() => null); if (r?.genre !== 'gpx') return toast(T('Ce fichier n’est pas un GPX.')); r.gpx.waypoints.push(...(p.gpx?.waypoints || [])); Object.assign(p, { gpx: r.gpx, edit: null }); delete p.trait; delete p.gpxIA; delete p.gpxRetire; await P.garde(p); suisPlan(p); rend(); toast(T('Tracé GPX ajouté')); }),
  'photo-change': (id) => surPlan(id, (p) => feuille(`${P.aPhoto(p) ? `<p class="gris" style="margin-bottom:14px">${T('Le nom et le GPX restent. Le calage sera à refaire.')}</p>` : ''}<div class="colonne">${pc() ? '' : btn(T('Photographier un plan'), { k: 'xl bloc', i: 'photo_camera', or: 1, fait: 'photo-prend:' + id })}${choix(':' + id)}</div>`, P.aPhoto(p) ? T('Changer la photo') : T('Ajouter un plan papier'))),
  'photo-prend': async (id) => { const p = id && P.plan(id); ferme(); const f = await choisitFichier('image/*', { photo: true }); if (f) await photoPour(f, p); },
  'photo-galerie': (id) => actionsPlan['photo-choisit'](id, 'image/*'),
  'photo-choisit': async (id, accepte) => { const p = id && P.plan(id); ferme(); const f = await choisitFichier(typeof accepte === 'string' ? accepte : IMAGES); if (!f) return; let g; try { g = await enImage(f); } catch (e) { console.warn(e); return toast(dit(e)); } if (g) await photoPour(g, p); },
  'photo-recue': async () => { if (image) await photoPour(image); },
  relire: (id, e, rend) => surPlan(id, (p) => { ferme(); lance(p, { refait: ecran() !== 'auto' }); return ecran() === 'auto' ? rend() : aller('auto/' + id); }),
  renommer: (id) => surPlan(id, (p) => { feuille(`<div class="champ" style="margin-bottom:14px"><input id="renom" aria-label="${T('Nom du plan')}" value="${esc(p.nom)}" maxlength="120" autocomplete="off" autofocus></div>${btn(T('Enregistrer'), { k: 'xl bloc', fait: 'renomme:' + id })}`, T('Renommer')); const i = $('#renom'); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') $('[data-fait^="renomme:"]').click(); }; }),
  renomme: (id, e, rend) => surPlan(id, async (p) => { const n = $('#renom').value.trim(); if (!n) return toast(T('Donnez un nom au plan')); p.nom = P.nomUnique(n, id); await P.garde(p); suisPlan(p); ferme(); rend(); }),
  jette: (id, e, rend) => surPlan(id, async (p) => { ferme(); await P.jette(p); await suisPlan(p); if (ecran() === 'plans') rend(); else await aller('plans'); toast(T('Plan mis à la corbeille'), [T('Annuler'), async () => { await P.restaure(p); suisPlan(p); if (ecran() === 'plans') rend(); }]); }),
  'b:hl': (id, on) => surPlan(id, async (p) => { p.horsLigne = on; await P.garde(p, { silence: true }); await suisPlan(p); }),
  'drive-essai': () => drive.synchronise(), 'drive-reprend': () => drive.connexion().catch((e) => { if (e.code !== 'ferme') toast(dit(e)); }),
  exemple: async () => { const deja = P.plans().find((p) => p.exemple); if (deja) return aller('suivre/' + deja.id); try { const r = await occupe(T('Ouverture de l’exemple…'), async () => { const f = await fetch('exemple.zip'); if (!f.ok) throw Object.assign(new Error('exemple'), { code: 'reseau' }); return (await lisArchive(await f.blob()))[0]; }), p = await recoit(r); p.modif = Date.now(); p.exemple = true; await P.garde(p); await repart('suivre/' + p.id); toast(T('Voici un plan papier posé sur la carte. Changez sa transparence dans Calques.')); } catch (e) { console.warn(e); toast(e instanceof TypeError ? dit({ code: 'reseau' }) : dit(e)); } },
  tri: async (k, e, rend) => { if (k === 'pres' && !dernierePosition()) { const c = await occupe(T('Recherche du GPS…'), () => currentPosition()); if (!c) return toast(T('Position pas encore connue')); } regle({ tri: k }); rend(); },
  'recois-fichier': async () => { ferme(); const f = await choisitFichier(FICHIERS); if (f) await recoisFichier(f); },
  'zone-ici': () => { metZone(null); redessineOu(); if (etatMoi !== 'ok') { etatMoi = null; return chercheMoi(); } },
  'zone-lieu': () => feuilleLieu((o) => { metZone({ lon: o.lon, lat: o.lat, nom: o.nom }); redessineOu(); }),
  'nouveau-papier': () => { ferme(); image = null; return aller('nouveau'); },
  nouveau: () => feuille(`<div class="bloc-c">${lig('add_a_photo', V, T('Un plan papier'), T('Photo, image ou PDF'), '', { fait: 'nouveau-papier' })}${lig('route', O, T('Ouvrir un fichier GPX ou un plan reçu'), '', '', { fait: 'recois-fichier' })}${pc() ? lig('draw', VIO, T('Dessiner un tracé'), '', '', { va: 'editeur' }) : ''}</div>`, T('Nouveau plan')),
};

export default {
  plans: { onglet: 'plans', large: 1, vif: 1, async html() {
    const moi = dernierePosition(), l = P.plans(), loin = new Map(l.map((p) => [p.id, loinDe(p, moi)])), droite = pc() ? btn(T('Nouveau plan'), { i: 'add_a_photo', or: 1, fait: 'nouveau' }) : rond('settings', T('Réglages'), { va: 'reglages' });
    if (!l.length) return tete(T('Mes plans'), { k: 'grande', dr: pc() ? '' : droite }) + bandeau() + vide('add_a_photo', V, T('Aucun plan pour l’instant'), T('Photographiez un plan papier, un panneau ou un topo-guide pour commencer.'), `<div class="colonne">${btn(T('Nouveau plan'), { k: 'xl', i: 'add_a_photo', or: 1, fait: 'nouveau' })}${btn(T('Essayer avec un exemple'), { k: 'xl clair', i: 'map', fait: 'exemple' })}</div>`);
    if (l.length > 1 && reglages.tri === 'nom') l.sort((a, b) => a.nom.localeCompare(b.nom, undefined, { numeric: true })); else if (l.length > 1 && reglages.tri === 'pres' && moi) l.sort((a, b) => (loin.get(a.id) ?? 1e9) - (loin.get(b.id) ?? 1e9));
    const u = await Promise.all(l.map((p) => (P.aPhoto(p) ? P.mini(p.id) : null)));
    return `${tete(T('Mes plans'), { k: 'grande', dr: droite })}${bandeau()}${l.length > 4 ? `<div class="chercheur"><label class="champ">${ic('search')}<input id="rech" type="search" value="${esc(cherche)}" placeholder="${T('Rechercher un plan…')}" aria-label="${T('Rechercher un plan…')}"></label></div>` : ''}${l.length > 2 ? `<div class="puces ligne">${TRIS().map(([k, t]) => `<button type="button" class="puce ${reglages.tri === k ? 'on' : ''}" aria-pressed="${reglages.tri === k}" data-fait="tri:${k}">${t}</button>`).join('')}</div>` : ''}<div class="defile"><div class="plans">${l.map((p, i) => carte(p, u[i], loin.get(p.id))).join('')}</div><p class="gris centre" id="rien" hidden>${T('Aucun plan à ce nom.')}</p></div>${pc() ? '' : btn(T('Nouveau plan'), { k: 'xl flotte', i: 'add_a_photo', or: 1, fait: 'nouveau' })}`; },
    apres(id, rend) {
      const r = $('#rech'), plat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), f = () => { cherche = r.value; let n = 0; $$('.plan').forEach((a) => { const v = plat($('b', a).textContent).includes(plat(cherche.trim())); a.hidden = !v; n += v; }); $('#rien').hidden = n > 0; }; if (r) { r.addEventListener('input', f); f(); } else cherche = '';
      return drive.surDrive(() => { if (drive.statut.etat !== 'encours' && !$('#dessus').firstChild && document.activeElement !== r) rend(); }); } },

  nouveau: { onglet: 'plans', html: () => { const boutons = image ? `${btn(T('Utiliser cette image'), { k: 'xl bloc', i: 'check', or: 1, fait: 'photo-recue' })}${choix('')}` : `${pc() ? '' : btn(T('Photographier un plan'), { k: 'xl bloc', i: 'photo_camera', or: 1, fait: 'photo-prend' })}${choix('')}`;
    return `${tete(T('Nouveau plan'), { ret: 'plans' })}<div class="defile"><div class="pad">${image ? '<div class="apercu" id="apercu"></div>' : ''}<div class="bloc-c"><label for="nomp"><b>${T('Nom du plan')}</b></label><div class="champ" style="margin:8px 0 0"><input id="nomp" value="${esc(nom)}" maxlength="120" placeholder="${esc(nomAuto())}" autocomplete="off" enterkeyhint="done"></div></div>
    ${blocZone()}${pc() ? `<div id="suitnom" class="colonne">${boutons}</div>` : ''}</div></div>${pc() ? '' : `<div class="pied-photo" id="suitnom">${image ? '' : `<p class="gris petit centre">${T('Cadrez le plan entier, bien à plat, sans reflet.')}</p>`}${boutons}</div>`}`; },
    apres() { const i = $('#nomp'); i.addEventListener('input', () => { nom = i.value; note('nom', nom); }); if (pc()) i.focus(); if (!zone) chercheMoi(); const z = $('#apercu'); if (z) { const u = URL.createObjectURL(image), g = new Image(); g.alt = ''; g.onerror = () => z.remove(); g.src = u; z.append(g); return () => URL.revokeObjectURL(u); } } },

  recu: { html: async () => {
    if (!recu || recu.genre === 'rate') return `${tete(T('Fichier reçu'), { ret: 'plans' })}<div class="defile"><div class="pad">${avis('error', T('Ce fichier n’est ni un GPX ni un plan PaperCrossRoads.'), 'err')}${btn(T('Choisir un autre fichier'), { k: 'xl bloc', fait: 'recois-fichier' })}</div></div>`;
    if (recu.genre === 'plan' && recu.liste.length > 1) return `${tete(T('Fichier reçu'), { ret: 'plans' })}${vide('folder_open', V, T('{n} plans dans ce fichier', { n: recu.liste.length }), T('Ils s’ajoutent aux vôtres. Un plan déjà là n’est pas doublé.'), btn(T('Ajouter à mes plans'), { k: 'xl', i: 'add', fait: 'recu-ajoute' }))}`;
    const g = recu.genre === 'gpx' ? recu.gpx : recu.liste[0].plan.gpx, m = recu.liste?.[0].fichiers.mini; recu.url ??= m ? URL.createObjectURL(m) : null;
    return `${tete(recu.genre === 'gpx' ? T('Fichier GPX') : T('Plan reçu'), { ret: 'plans' })}<div class="defile"><div class="pad"><article class="plan fixe" style="--c:${E}">${MOTIF}<div class="haut"><div><b>${esc(recu.nom || recu.liste[0].plan.nom)}</b></div></div><div class="mini grand">${recu.url ? `<img src="${recu.url}" alt="">` : g?.segments.length ? dessinTrace(g) : ''}</div><div class="bas">${g?.segments.length ? `<span class="et j">${ic('route')}${distance(g.distance)}</span>` : ''}${g?.waypoints.length ? `<span class="et">${ic('flag')}${g.waypoints.length}</span>` : ''}${recu.liste ? `<span class="et">${ic('map')}${T('Papier')}</span>` : ''}</div></article>${btn(T('Ajouter à mes plans'), { k: 'xl bloc', i: 'add', fait: 'recu-ajoute' })}</div></div>`; },
    actions: { 'recu-ajoute': async () => {
      const r = recu, ed = dansPile('editeur'); if (!r) return; recu = null; let p;
      try { if (r.genre === 'gpx') p = await P.cree({ nom: r.nom, gpx: r.gpx, fini: true }); else if (r.liste.length > 1) { const n = await occupe(T('Ajout des plans…'), () => reprend(r.liste)); await repart0(); return toast(n ? T('{n} plans ajoutés', { n }) : T('Ces plans étaient déjà là')); } else p = await occupe(T('Ajout du plan…'), () => recoit(r.liste[0])); }
      catch (e) { console.warn(e); recu = r; return toast(dit(e)); }
      suisPlan(p); if (ed && r.genre === 'gpx') await repart('editeur/' + p.id); else await repart(routePlan(p)); toast(T('Ajouté à vos plans')); } } },

  corbeille: { onglet: 'reglages', html: () => { const l = P.corbeille(); return tete(T('Corbeille'), { ret: 'reglages' }) + (!l.length ? vide('delete', V, T('La corbeille est vide'), '') : `<div class="defile"><div class="pad"><p class="gris" style="margin-bottom:12px">${T('Les plans sont effacés pour de bon après {n} jours.', { n: P.JOURS_CORBEILLE })}</p><div class="bloc-c">${l.map((p) => `<div class="lig"><span class="t"><b>${esc(p.nom)}</b><small>${T('Supprimé')} : ${quand(p.supprime)}</small></span>${btn(T('Restaurer'), { k: 'clair', fait: 'restaure:' + p.id })}</div>`).join('')}</div>${btn(T('Vider la corbeille'), { k: 'rouge bloc', i: 'delete', fait: 'vider' })}</div></div>`); },
    actions: {
      restaure: async (id, e, rend) => { const p = P.existe(id); if (!p) return; await P.restaure(p); suisPlan(p); rend(); toast(T('Plan remis dans Mes plans')); },
      vider: () => { const n = P.corbeille().length; feuille(`<p style="margin-bottom:14px">${n > 1 ? T('Ces {n} plans seront effacés pour de bon.', { n }) : T('Ce plan sera effacé pour de bon.')}${drive.connecte() ? ' ' + T('Ils partent aussi de votre Drive.') : ''}</p><div class="colonne">${btn(T('Effacer pour de bon'), { k: 'xl bloc rouge', fait: 'vide' })}${btn(T('Les garder'), { k: 'xl bloc clair', fait: 'ferme' })}</div>`, T('Vider la corbeille ?')); },
      vide: async (x, e, rend) => { ferme(); for (const p of P.corbeille()) { await P.effacePourDeBon(p.id); await supprimeZone('plan-' + p.id); drive.noteEfface(p.id); } rend(); toast(T('Corbeille vidée')); } } },
};
const repart0 = () => aller('plans');
