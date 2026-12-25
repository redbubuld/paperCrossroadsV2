/** Comparaison du plan et de la carte, hors de l'écran pour ne pas le figer. */
import { poseTrait } from './calc/trait.js';
import { couchesPlan, couchesCarte, compare } from './calc/recale.js';
self.onmessage = ({ data: { plan, carte, lignes, w, h, o } }) => { try { if (lignes) return self.postMessage({ l: poseTrait(new Uint8ClampedArray(plan), w, h, lignes) }); self.postMessage({ l: compare(couchesPlan(new Uint8ClampedArray(plan), w, h), couchesCarte(new Uint8ClampedArray(carte), w, h), w, h, o) }); } catch (e) { self.postMessage({ e: String(e) }); } };
