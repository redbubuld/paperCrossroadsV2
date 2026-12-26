/** Passage d'un écran à l'autre. La pile des écrans vit dans l'historique : le bouton retour du téléphone marche partout, sans boucle. */
let rend = () => {}; export const surRendu = (f) => { rend = f; };
/* Le bouton retour du téléphone ferme d'abord la feuille ouverte. Une étape de garde, posée à l'ouverture, encaisse ce retour ; elle est retirée avant tout changement d'écran. */
let avantRetour = () => false; export const surRetour = (f) => { avantRetour = f; };
export const poseGarde = () => { if (pile.length && !history.state?.garde) history.pushState({ pile, garde: 1 }, '', adresse(ici())); };
const leve = () => (history.state?.garde ? recule(1) : null);
const PARENT = { installer: 'accueil', cafe: 'plans', cle: 'reglages', identifiant: 'reglages', cartes: 'reglages', zone: 'cartes', corbeille: 'reglages', pdf: 'editeur' };
const RACINES = ['accueil', 'plans'];
let pile = []; export const ici = () => pile.at(-1); export const dansPile = (r) => pile.includes(r); export const profondeur = () => pile.length; export const ecran = () => ici().split('/')[0];
const adresse = (r) => '#/' + r, lis = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
const pose = (p, m) => { pile = p; history[m]({ pile }, '', adresse(ici())); };

let attendu = null;
addEventListener('popstate', (e) => { if (!attendu && e.state?.pile && String(e.state.pile) === String(pile)) { if (!e.state.garde && !avantRetour()) history.back(); return; } pile = e.state?.pile || [lis() || 'plans']; if (!e.state?.pile) history.replaceState({ pile }, ''); if (attendu) { const f = attendu; attendu = null; f(); } else rend(); });
const recule = (n) => new Promise((ok) => { attendu = ok; history.go(-n); setTimeout(() => { if (attendu === ok) { attendu = null; ok(); } }, 1500); });

export function demarre(defaut) { const p = history.state?.pile; if (p?.length) pile = p; else pose([lis() || defaut], 'replaceState'); rend(); }
/** Va à un écran. S'il est déjà derrière nous, on y revient au lieu de l'empiler une deuxième fois. */
export async function aller(r, { remplace = false } = {}) {
  const k = pile.lastIndexOf(r);
  if (k >= 0 && k === pile.length - 1) return rend();
  await leve();
  if (k >= 0) { await recule(pile.length - 1 - k); return rend(); }
  if (RACINES.includes(r)) return racine(r); if (ecran() === 'auto') remplace = true; /* on ne revient jamais sur l'écran d'attente de l'IA */
  pose(remplace ? [...pile.slice(0, -1), r] : [...pile, r], remplace ? 'replaceState' : 'pushState'); rend();
}
async function racine(r) { await leve(); if (pile.length > 1) await recule(pile.length - 1); pose([r], 'replaceState'); rend(); }
/** Fin d'un parcours : on repart de Mes plans, puis on montre l'écran. */
export async function repart(r) { await leve(); const k = pile.lastIndexOf('plans'); if (k >= 0) { if (k < pile.length - 1) await recule(pile.length - 1 - k); } else { if (pile.length > 1) await recule(pile.length - 1); pose(['plans'], 'replaceState'); } pose([...pile, r], 'pushState'); rend(); }
export async function retour(defaut) { await leve(); if (pile.length > 1) { await recule(1); return rend(); } pose([defaut || PARENT[ecran()] || 'plans'], 'replaceState'); rend(); }
/** Change l'adresse sans refaire l'écran (le tracé vient d'être créé, par exemple). */
export const renomme = (r) => { const p = [...pile.slice(0, -1), r]; if (!history.state?.garde) return pose(p, 'replaceState'); pile = p; recule(1).then(() => pose(p, 'replaceState')); };
