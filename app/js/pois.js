/** Points d'intérêt : le type est écrit en clair dans le GPX pour rester lisible par les autres apps. */
import { T } from './langues.js';
const V = '#17713a', O = '#b4500b', B = '#2456c9', P = '#5b3fc4', R = '#a3261e', E = '#0f6f75';
export const types = () => [
  { id: 'start', icone: 'flag', nom: T('Départ'), couleur: V, mots: /start|depart|départ|flag/i }, { id: 'finish', icone: 'sports_score', nom: T('Arrivée'), couleur: R, mots: /finish|arriv|\bend\b/i },
  { id: 'food', icone: 'restaurant', nom: T('Ravito'), couleur: O, mots: /food|ravito|restaurant|picnic|bar\b/i }, { id: 'parking', icone: 'local_parking', nom: T('Parking'), couleur: B, mots: /parking/i },
  { id: 'water', icone: 'water_drop', nom: T('Eau'), couleur: E, mots: /water|\beau\b|fontaine|drink/i }, { id: 'viewpoint', icone: 'visibility', nom: T('Point de vue'), couleur: P, mots: /view|scenic|vue|summit|sommet/i },
  { id: 'first_aid', icone: 'medical_services', nom: T('Secours'), couleur: R, mots: /aid|medic|secours/i }, { id: 'danger', icone: 'warning', nom: T('Danger'), couleur: O, mots: /danger|caution|warn/i },
];
export function typePoi(w) { const l = types(), t = String(w.type || ''); return l.find((x) => x.id === t) || (t && l.find((x) => x.mots.test(t))) || { id: '', icone: 'flag', nom: T('Point'), couleur: V }; }
