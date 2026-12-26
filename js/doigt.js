/** Se comporter comme une app et non comme une page : clavier, zoom involontaire, appui long, feuilles qu'on tire vers le bas. */
import { $, ferme } from './ui.js';

const racine = document.documentElement, vv = window.visualViewport, saisit = (e) => !!e?.matches?.('input:not([type=range],[type=file],[type=checkbox]),textarea');
export const tactile = matchMedia('(pointer:coarse)').matches;

/* ---- clavier : l'écran se réduit à ce qui reste visible, et le champ y est amené ---- */
function montre(e) {
  let z = e.parentElement; while (z && z !== document.body && !(z.scrollHeight > z.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(z).overflowY))) z = z.parentElement; if (!z || z === document.body) return;
  const b = z.getBoundingClientRect(), r = e.getBoundingClientRect(), a = { top: r.top, bottom: r.bottom };
  const suite = [...z.querySelectorAll('.btn')].find((x) => x.offsetParent && e.compareDocumentPosition(x) & 4)?.getBoundingClientRect(); if (suite && suite.bottom - a.top < b.height - 40) a.bottom = suite.bottom; /* le bouton qui valide reste visible avec le champ */
  if (a.top < b.top + 12) z.scrollTop -= b.top + 24 - a.top; else if (a.bottom > b.bottom - 12) z.scrollTop += a.bottom - b.bottom + 24;
}
function clavier() {
  const e = document.activeElement, haut = racine.clientHeight, ouvert = saisit(e) && vv.scale < 1.05 && haut - vv.height > 120, avant = racine.classList.contains('clavier');
  racine.classList.toggle('clavier', ouvert); racine.classList.toggle('clavier-e', ouvert && $('#ecran').contains(e)); if (!ouvert) { if (avant) scrollTo(0, 0); return; }
  racine.style.setProperty('--vt', vv.offsetTop + 'px'); racine.style.setProperty('--vh', vv.height + 'px'); montre(e);
}
/** Vrai pendant une saisie : l'écran ne doit pas être refait. */
export const enSaisie = () => saisit(document.activeElement);

/** Tire une feuille vers le bas pour la fermer. */
function feuilles() {
  let d = null; const fin = (e) => { if (!d) return; const { f, y, t, actif } = d, dy = e.clientY - y; d = null; if (!actif) return; f.style.transition = 'transform .18s'; if (e.type === 'pointerup' && (dy > 110 || dy / (e.timeStamp - t) > .6)) { f.style.transform = 'translateY(110%)'; setTimeout(() => f.isConnected && ferme(), 160); } else f.style.transform = ''; };
  document.addEventListener('pointerdown', (e) => { const f = e.pointerType !== 'mouse' && e.isPrimary && e.target.closest('.tel .feuille'); d = f && !e.target.closest('input,select,canvas,.relief-svg') && f.scrollTop <= 0 ? { f, y: e.clientY, x: e.clientX, t: e.timeStamp } : null; });
  document.addEventListener('touchmove', (e) => {
    if (!d) return; const { clientX: x, clientY: y } = e.touches[0], dy = y - d.y; if (e.touches.length > 1 || !d.f.isConnected) { d.f.style.transform = ''; d = null; return; }
    if (!d.actif) { if (Math.abs(dy) < 8 && Math.abs(x - d.x) < 8) return; if (dy < 0 || Math.abs(x - d.x) > dy) { d = null; return; } d.actif = true; d.f.style.animation = 'none'; d.f.style.transition = 'none'; }
    if (e.cancelable) e.preventDefault(); d.f.style.transform = `translateY(${Math.max(0, dy)}px)`;
  }, { passive: false });
  const touche = (e) => { const t = e.changedTouches[0]; fin({ type: e.type === 'touchend' ? 'pointerup' : e.type, clientY: t.clientY, timeStamp: e.timeStamp }); }; document.addEventListener('touchend', touche); document.addEventListener('touchcancel', touche);
}

export function commeUneApp() {
  if (vv) { let k; const f = () => { cancelAnimationFrame(k); k = requestAnimationFrame(clavier); }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); document.addEventListener('focusin', f); document.addEventListener('focusout', f); }
  /* iOS fait défiler des cadres fixes pour montrer un champ : on les remet en place, le reste est géré ci-dessus */
  document.addEventListener('scroll', (e) => { const t = e.target; if (t.id === 'ecran' || t.id === 'dessus' || t.matches?.('.app,.milieu')) t.scrollTop = t.scrollLeft = 0; }, true);
  /* la photo et la carte gèrent leur propre zoom ; la page, elle, ne grossit jamais */
  for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dragstart', (e) => { if (e.target.closest?.('img,a,svg')) e.preventDefault(); });
  if (!tactile) return; racine.classList.add('doigt-ok');
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input,textarea,.coord,.mail')) e.preventDefault(); });
  document.addEventListener('touchstart', () => {}, { passive: true }); /* iOS n'affiche l'état appuyé des boutons qu'avec un écouteur */
  /* toucher ailleurs, ou faire défiler, referme le clavier ; après le clic, pour ne pas le faire rater */
  document.addEventListener('click', (e) => { if (enSaisie() && !e.target.closest('input,textarea,label,.champ')) document.activeElement.blur(); });
  let y0 = 0; document.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true }); document.addEventListener('touchmove', (e) => { if (enSaisie() && !saisit(e.target) && Math.abs(e.touches[0].clientY - y0) > 24) document.activeElement.blur(); }, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && saisit(e.target)) setTimeout(() => e.target.blur()); });
  feuilles();
}
