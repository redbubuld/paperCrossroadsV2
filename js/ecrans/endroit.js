/** Un endroit de la carte : coordonnées à lire ou à envoyer, point à marquer, lieux utiles. */
import { T, distance, altitudeTxt, heure, duree } from '../langues.js';
import * as P from '../plans.js';
import { reglages, regle } from '../base.js';
import { btn, lig, ic, esc, tourne, enLigne, pc, $, $$, feuille, ferme, toast, dit, V, B, R, O } from '../ui.js';
import { types, typePoi } from '../pois.js';
import { decimal, sexagesimal, utm } from '../calc/coords.js';
import { soleil } from '../calc/soleil.js';
import { plusPres } from '../calc/trace.js';
import { haversine } from '../calc/gpx.js';
import { altitude } from '../services.js';
import { genres, lieuxUtiles } from '../lieux.js';
import { dernierePosition } from '../capteurs.js';

const adresse = (e) => `https://www.google.com/maps?q=${e.lat.toFixed(6)},${e.lon.toFixed(6)}`;
const copie = (t) => (navigator.clipboard?.writeText(t) ?? Promise.reject()).then(() => toast(T('Copié')), () => toast(t));
async function envoie(e, nom) {
  const t = `${nom || (e.moi ? T('Je suis ici') : T('Rendez-vous ici'))} : ${decimal(e.lon, e.lat)}\n${adresse(e)}`;
  if (navigator.share && !pc()) { try { await navigator.share({ text: t }); return; } catch (x) { if (x.name === 'AbortError') return; } } await copie(t);
}
/** Le jour qu'il reste : « Coucher du soleil à 16:41, dans 2 h 10 ». */
export function jourRestant(lon, lat, t = Date.now()) { const s = soleil(lon, lat, new Date(t)); if (!s) return ''; const m = (s.coucher - t) / 6e4; return m > 0 ? T('Coucher du soleil à {h}, dans {d}', { h: heure(s.coucher), d: duree(m) }) : T('Le soleil s’est couché à {h}', { h: heure(s.coucher) }); }

/** Feuille d'un endroit. e : { lon, lat, moi, precision, alt, nom, sous }. o.marque(e) : ajoute un point au plan. o.retire() : pour un point déjà posé. */
export function feuilleEndroit(e, o = {}) {
  const moi = !e.moi && dernierePosition(), u = utm(e.lon, e.lat), nuit = e.moi && jourRestant(e.lon, e.lat);
  const sous = [e.sous, moi ? T('À {d} de vous', { d: distance(haversine([moi.longitude, moi.latitude], [e.lon, e.lat])) }) : '', e.precision ? T('GPS précis à {d}', { d: distance(Math.max(5, e.precision)) }) : ''].filter(Boolean).join(' · ');
  feuille(`${sous ? `<p class="gris" style="margin-bottom:12px">${sous}</p>` : ''}<div class="bloc-c coord"><div class="gros petit-gros" dir="ltr">${decimal(e.lon, e.lat)}</div><div class="gris petit" dir="ltr">${sexagesimal(e.lon, e.lat)}</div>${u ? `<div class="gris petit" dir="ltr">UTM ${u}</div>` : ''}<div class="gris petit" id="eal"></div>${nuit ? `<div class="gris petit">${ic('wb_twilight', 's')} ${nuit}</div>` : ''}</div>
    <div class="bloc-c">${lig('share', V, T('Envoyer cette position'), T('Avec un lien vers la carte'), '', { id: 'e-envoie' })}${lig('content_copy', B, T('Copier les coordonnées'), '', '', { id: 'e-copie' })}${o.marque ? lig('add_location_alt', O, e.moi ? T('Marquer cet endroit') : T('Ajouter au plan'), T('Un point gardé avec le plan'), '', { id: 'e-marque' }) : ''}${e.moi ? '' : lig('directions', B, T('Y aller'), T('Ouvre l’itinéraire dans Google Maps'), '', { id: 'e-va' })}${o.retire ? lig('delete', R, T('Retirer ce point'), '', '', { id: 'e-retire' }) : ''}</div>${e.moi && !pc() ? `<a class="btn xl bloc rouge" href="tel:112">${ic('sos')}<span>${T('Appeler les secours, 112')}</span></a>` : ''}`, e.nom || (e.moi ? T('Ma position') : T('Cet endroit')));
  $$('.feuille .lig[id]').forEach((b) => { b.type = 'button'; });
  const met = (a) => { const z = $('#eal'); if (z && a != null) z.textContent = `${T('Altitude')} : ${altitudeTxt(a)}`; }, z = $('#eal'); if (e.alt != null && !e.moi) met(e.alt); else { if (e.alt != null) met(e.alt); if (enLigne()) altitude(e.lon, e.lat).then((a) => z.isConnected && met(a)).catch(() => {}); }
  $('#e-envoie').onclick = () => { ferme(); envoie(e, e.nom); }; $('#e-copie').onclick = () => { ferme(); copie(decimal(e.lon, e.lat)); };
  if (o.marque) $('#e-marque').onclick = () => (o.direct ? (ferme(), o.marque(e)) : feuillePoint((x) => o.marque({ ...e, ...x, name: x.nom }), e)); if (!e.moi) $('#e-va').onclick = () => { ferme(); window.open(`https://www.google.com/maps/dir/?api=1&destination=${e.lat.toFixed(6)},${e.lon.toFixed(6)}`, '_blank', 'noopener'); }; if (o.retire) $('#e-retire').onclick = () => { ferme(); o.retire(); };
}
/** Choix d'un genre de point et de son nom. */
export function feuillePoint(sur, e = {}, verbe = T('Marquer cet endroit')) {
  const l = [...types(), { id: '', ...typePoi({}) }], k = Math.max(0, e.type != null ? l.findIndex((y) => y.id === e.type) : l.length - 1);
  feuille(`<div class="puces" id="tpoi" role="radiogroup" style="margin-bottom:16px">${l.map((y, i) => `<button type="button" role="radio" aria-checked="${i === k}" class="puce ${i === k ? 'on' : ''}" data-t="${y.id}"><span class="poi" style="--c:${y.couleur}">${ic(y.icone, 'f')}</span>${y.nom}</button>`).join('')}</div><div class="champ" style="margin-bottom:14px"><input id="poin" maxlength="120" value="${esc(e.nom || '')}" aria-label="${T('Nom du point')}" placeholder="${T('Nom du point, facultatif')}" autocomplete="off"></div>${btn(verbe, { k: 'xl bloc', id: 'poiok' })}`, T('Point d’intérêt'));
  $$('#tpoi .puce').forEach((b) => { b.onclick = () => $$('#tpoi .puce').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); });
  $('#poiok').onclick = () => { const x = { type: $('#tpoi .on').dataset.t, nom: $('#poin').value.trim() }; ferme(); sur(x); }; $('#poin').onkeydown = (v) => { if (v.key === 'Enter') $('#poiok').click(); };
}

/* ---- lieux utiles ---- */
const PRES = 400;
/**
 * Affiche sur la carte C les genres choisis, et sait en donner la liste.
 * o.fait() : distance déjà parcourue, ou null. o.marque(e) : ajoute le lieu au plan. o.va(lieu) : amène la carte dessus.
 */
export function lieuxDuPlan(C, p, o) {
  const G = genres(), tr = p.gpx?.segments.length ? p.gpx : null, boite = P.emprise(p); let l = [], tour = 0;
  const range = (q) => { if (tr && q.le == null) { const x = plusPres(tr, q.lon, q.lat); q.le = x.le; q.ecart = x.d; } return q; };
  const ouvre = (q) => { const g = G.find((x) => x.id === q.genre); range(q); feuilleEndroit({ lon: q.lon, lat: q.lat, nom: q.nom || g.nom, sous: [q.nom ? g.nom : '', tr && q.ecart < 5000 ? (q.ecart > 30 ? T('À {d} du tracé', { d: distance(q.ecart) }) : T('Sur le tracé')) : ''].filter(Boolean).join(' · ') }, { direct: true, marque: () => o.marque({ lon: q.lon, lat: q.lat, name: q.nom || g.nom, type: g.poi }) }); };
  async function charge() {
    const ids = reglages.utiles, n = ++tour; if (!ids.length) { l = []; await C.utiles([], G, () => {}); return l; }
    const r = await lieuxUtiles({ gpx: tr, boite, pres: dernierePosition() }, ids); if (n !== tour || C.mort) return l; l = r; await C.utiles(l, G, (i) => ouvre(l[i])); return l;
  }
  const liste = () => {
    const z = $('#lutiles'); if (!z) return; if (!reglages.utiles.length) { z.innerHTML = `<p class="gris">${T('Choisissez ce que vous voulez voir sur la carte.')}</p>`; return; }
    const moi = dernierePosition(), fait = o.fait(); let v = l.map(range); if (tr) { v = v.filter((q) => q.ecart <= PRES).sort((a, b) => a.le - b.le); if (fait != null) v = [...v.filter((q) => q.le >= fait - 30), ...v.filter((q) => q.le < fait - 30)]; } else if (moi) v = v.map((q) => ({ ...q, d: haversine([moi.longitude, moi.latitude], [q.lon, q.lat]) })).sort((a, b) => a.d - b.d);
    const ou = (q) => (tr ? [fait == null ? T('À {d} du départ', { d: distance(q.le) }) : q.le >= fait - 30 ? T('Dans {d}', { d: distance(Math.max(0, q.le - fait)) }) : T('{d} en arrière', { d: distance(fait - q.le) }), q.ecart > 30 ? T('à {d} du tracé', { d: distance(q.ecart) }) : T('sur le tracé')].join(', ') : q.d != null ? T('À {d} de vous', { d: distance(q.d) }) : '');
    z.innerHTML = v.length ? `<h3 class="petit gris titre-l">${tr ? T('Le long du tracé') : T('Autour du plan')}</h3><div class="bloc-c">${v.slice(0, 80).map((q, i) => { const g = G.find((x) => x.id === q.genre); return `<button type="button" class="lig" data-l="${i}"><span class="poi" style="--c:${g.couleur}">${ic(g.icone, 'f')}</span><span class="t"><b>${esc(q.nom || g.nom)}</b><small>${ou(q)}</small></span>${ic('chevron_right')}</button>`; }).join('')}</div>` : `<p class="gris">${tr ? T('Rien de connu à moins de {d} du tracé.', { d: distance(PRES) }) : T('Rien de connu autour de ce plan.')}</p>`;
    $$('[data-l]', z).forEach((b) => { b.onclick = () => { const q = v[b.dataset.l]; ferme(); o.va(q); }; });
  };
  const lisEtListe = async () => { const z = $('#lutiles'); if (z && reglages.utiles.length) z.innerHTML = `<p class="gris attente">${tourne}${T('Lecture de la carte…')}</p>`; try { await charge(); liste(); } catch (e) { console.info('lieux utiles', e.message); const y = $('#lutiles'); if (y) y.innerHTML = `<p class="gris">${dit(e)}</p>`; } };
  return {
    charge: () => charge().catch((e) => console.info('lieux utiles', e.message)), ouvre,
    feuille() {
      feuille(`<div class="puces" id="gutiles" style="margin-bottom:16px">${G.map((g) => { const on = reglages.utiles.includes(g.id); return `<button type="button" class="puce ${on ? 'on' : ''}" aria-pressed="${on}" data-g="${g.id}"><span class="poi" style="--c:${g.couleur}">${ic(g.icone, 'f')}</span>${g.nom}</button>`; }).join('')}</div><div id="lutiles" aria-live="polite"></div><p class="gris petit">${T('Ces lieux viennent d’OpenStreetMap. Vérifiez que l’eau est potable et les horaires avant de compter dessus.')}</p>`, T('Lieux utiles'));
      $$('#gutiles [data-g]').forEach((b) => { b.onclick = () => { const k = b.dataset.g, on = !reglages.utiles.includes(k); regle({ utiles: on ? [...reglages.utiles, k] : reglages.utiles.filter((x) => x !== k) }); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); lisEtListe(); }; });
      if (l.length) liste(); else lisEtListe();
    } };
}
