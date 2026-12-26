/** Démarrage, affichage des écrans et des actions. */
import * as P from './plans.js';
import * as drive from './drive.js';
import * as H from './horsligne.js';
import { reglages } from './base.js';
import { T, choisitLangue } from './langues.js';
import { surRendu, surRetour, profondeur, demarre, aller, retour, ici } from './chemin.js';
import { prechauffe } from './capteurs.js';
import { CONFIG } from '../config.js';
import { $, esc, ic, ferme, toast, pc, LOGO } from './ui.js';
import decouvrir, { installee } from './ecrans/decouvrir.js';
import { commeUneApp, enSaisie } from './doigt.js';
import liste, { actionsPlan, recoisFichier } from './ecrans/liste.js';
import creation, { actionsCalques, enTravail } from './ecrans/creation.js';
import dessin from './ecrans/dessin.js';
import suivre from './ecrans/suivre.js';
import ecransReglages, { appliqueTheme } from './ecrans/reglages.js';

const E = { ...decouvrir, ...liste, ...creation, ...dessin, ...suivre, ...ecransReglages };
let fini = null, courant = null, tour = 0, niveau = 0; const hauteurs = new Map(); /* où on en était dans chaque liste */

function coque(html, o) {
  if (!pc() || o.seul) return `<main class="app">${html}</main>`;
  const b = (id, i, l, r) => `<button type="button" class="${o.onglet === id ? 'on' : ''}" ${o.onglet === id ? 'aria-current="page"' : ''} ${r}>${ic(i)}${l}</button>`;
  return `<div class="pcapp"><nav class="rail" aria-label="PaperCrossRoads"><span class="nom">${LOGO}PaperCrossRoads</span>${b('plans', 'map', T('Mes plans'), 'data-va="plans"')}${b('editeur', 'draw', T('Éditeur'), 'data-fait="editeur-ouvre"')}${b('reglages', 'settings', T('Réglages'), 'data-va="reglages"')}<span class="grow"></span>${CONFIG.cafe ? b('cafe', 'local_cafe', T('Offrir un café'), 'data-va="cafe"') : ''}</nav><main class="milieu ${o.large ? '' : 'etroit'}">${html}</main></div>`;
}
/** Affiche l'écran du haut de la pile. L'écran quitté rend ses ressources (GPS, carte, écran allumé). */
async function rendre() {
  const n = ++tour, r = ici(), [nom, id] = r.split('/'), d = E[nom]; if (!d) return aller('plans');
  if (courant && courant !== r) $('.occupe #arrete')?.click(); /* on quitte l'écran : le travail en cours s'arrête */
  fini?.(); fini = null; const html = await d.html(id); if (n !== tour) return; ferme(); const la = $('.defile')?.scrollTop || 0; if (courant) hauteurs.set(courant, la); const p = profondeur(), change = courant && courant !== r, revient = change && p < niveau, m = !change ? la : revient ? hauteurs.get(r) : 0; niveau = p; courant = r; document.body.className = pc() ? 'pc' : 'tel'; $('#ecran').innerHTML = coque(html, d); if (change && !pc()) $('#ecran').firstElementChild.classList.add(revient ? 'revient' : 'arrive');
  if (m) { const z = $('.defile'); if (z) z.scrollTop = m; } const f = d.apres?.(id, () => (ici().split('/')[0] === nom ? rendre() : undefined)); if (typeof f === 'function') fini = f; else f?.then?.((g) => { if (typeof g !== 'function') return; if (n === tour) fini = g; else g(); });
}
const communes = { ...actionsPlan, ...actionsCalques, ferme, retour: (d) => retour(d), 'editeur-ouvre': () => aller(reglages.dernier && P.plan(reglages.dernier) ? 'editeur/' + reglages.dernier : 'editeur') };
const echoue = (e) => { console.error(e); toast(e?.code === 'plein' ? T('L’appareil n’a plus de place.') : T('Quelque chose n’a pas marché. Réessayez.')); };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-va],[data-fait]'); if (!b) { const p = e.target.closest('.plan[data-id]'); if (p) $('[data-va]', p)?.click(); return; }
  if (b.dataset.va) { e.preventDefault(); ferme(); aller(b.dataset.va).catch(echoue); return; }
  const [a, x, y] = b.dataset.fait.split(':'), loc = E[ici().split('/')[0]].actions || {};
  try {
    if (a === 'bascule') { const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); Promise.resolve((loc['b:' + x] || communes['b:' + x])?.(y, on, rendre)).catch(echoue); return; }
    Promise.resolve((loc[a] || communes[a])?.(x, b, rendre, y)).catch(echoue);
  } catch (err) { echoue(err); }
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ferme();
  const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y') && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) { const a = E[ici().split('/')[0]].actions?.[k === 'y' || e.shiftKey ? 'trace-refait' : 'trace-annule']; if (a) { e.preventDefault(); a(); } }
});
/* tourner une tablette change la mise en page : on attend la fin d'un travail en cours pour ne pas le relancer */
let large = pc(), tard; const ajuste = () => { clearTimeout(tard); if (pc() === large) return; if ($('.occupe') || enSaisie()) { tard = setTimeout(ajuste, 400); return; } large = pc(); rendre(); }; addEventListener('resize', ajuste);
for (const ev of ['online', 'offline']) addEventListener(ev, () => { const n = ici()?.split('/')[0]; if (['plans', 'reglages', 'cartes', 'cle'].includes(n) && !$('#dessus').firstChild && document.activeElement?.tagName !== 'INPUT') rendre(); });
/* un fichier déposé dans la fenêtre s'ouvre comme un fichier reçu */
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) recoisFichier(f); });
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f && !$('#dessus').firstChild) { e.preventDefault(); recoisFichier(f); } });

async function fichierPartage() { try { const c = await caches.open('recu'), r = await c.match('fichier'); if (!r) return; await c.delete('fichier'); await recoisFichier(new File([await r.blob()], decodeURIComponent(r.headers.get('x-nom') || ''))); } catch (e) { console.warn(e); } }
async function servicePage() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return; const r = await navigator.serviceWorker.register('sw.js'); let dit = null;
  /* la mise à jour se fait d'elle-même quand rien n'est en cours ; sinon on la propose, et elle attend le retour à un écran calme */
  const calme = () => ['plans', 'accueil', 'reglages'].includes(ici()?.split('/')[0]) && !$('#dessus').firstChild && !$('.occupe') && !enTravail() && drive.statut.etat !== 'encours' && document.activeElement?.tagName !== 'INPUT';
  const passe = (w) => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage('active'); };
  const propose = () => { const w = r.waiting; if (!w || !navigator.serviceWorker.controller) return; if (calme()) return passe(w); if (dit !== w) { dit = w; toast(T('Une nouvelle version est prête'), [T('Actualiser'), () => passe(w)]); } };
  propose(); r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') setTimeout(propose, 300); }); });
  document.addEventListener('visibilitychange', () => { propose(); if (!document.hidden) r.update().catch(() => {}); }); /* une app installée reste ouverte des jours : on revérifie à chaque retour */
}
(async () => {
  commeUneApp(); surRetour(() => { if (!$('#dessus').firstChild) return false; ferme(); return true; }); appliqueTheme(); await choisitLangue(reglages.langue).catch(() => {}); surRendu(rendre); prechauffe();
  try { await P.charge(); await H.charge(); } catch (e) { console.error(e); $('#ecran').innerHTML = `<div class="vide"><h2>PaperCrossRoads</h2><p>${esc(T('Ce navigateur bloque le stockage. Quittez la navigation privée.'))}</p></div>`; return; }
  P.surChangement(() => drive.bientot()); demarre(installee() || P.plans().length ? 'plans' : 'accueil');
  if (new URLSearchParams(location.search).has('recu')) { history.replaceState(history.state, '', location.pathname + location.hash); fichierPartage(); }
  window.launchQueue?.setConsumer(async (l) => { if (l.files?.[0]) recoisFichier(await l.files[0].getFile()); });
  H.verifiePlans().then(H.reprends).catch((e) => console.warn(e)); if (drive.connecte()) { drive.prepare().catch(() => {}); drive.synchronise(); } servicePage().catch((e) => console.warn(e));
})();
