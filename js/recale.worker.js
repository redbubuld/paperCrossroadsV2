/** Comparaison du plan et de la carte, hors de l'écran pour ne pas le figer. */
import { poseTrait } from './calc/trait.js';
import { couchesPlan, couchesCarte, compare } from './calc/recale.js';
import { cherche, reduit } from './calc/cherche.js';
const px = (b) => new Uint8ClampedArray(b);
/* le plan réduit est gardé d'une échelle à l'autre */
let petit = null;
function trouve({ plan, w, h, W, H, carte, T, N, echelles, angles, portee }) { petit ??= couchesPlan(px(plan), w, h).map((c) => reduit(c, w, h, W, H)); return [...cherche({ couches: petit, w: W, h: H }, [{ couches: couchesCarte(px(carte), T, T).map((c) => reduit(c, T, T, N, N)), portee }], { N, echelles, angles })]; }
self.onmessage = ({ data: { plan, carte, lignes, w, h, o, cherche: c } }) => { try { self.postMessage({ l: c ? trouve(c) : lignes ? poseTrait(px(plan), w, h, lignes) : compare(couchesPlan(px(plan), w, h), couchesCarte(px(carte), w, h), w, h, o) }); } catch (e) { self.postMessage({ e: String(e) }); } };
