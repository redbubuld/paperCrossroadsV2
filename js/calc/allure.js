/** Temps de parcours : la montée compte comme de la distance en plus, et le rythme s'apprend en marchant. */
import { montee } from './trace.js';
export const DEPART = { marche: 4.5, course: 9, velo: 15 }; /* km/h à plat */
const MONTEE = 8; /* 100 m de montée valent 800 m à plat */
/** Mètres « à plat » entre deux distances du tracé. */
export const effort = (pr, a, b) => Math.max(0, b - a) + MONTEE * (pr ? montee(pr, a, b) : 0);
export const minutes = (pr, a, b, kmh) => effort(pr, a, b) / (kmh * 1000 / 60);
/** Rythme mesuré entre deux relevés [heure ms, mètres] : km/h à plat, ou 0 si c'est trop court pour juger. */
export function mesure(pr, [t0, a], [t1, b], minMin = 4, minM = 150) { const h = (t1 - t0) / 36e5, m = effort(pr, a, b); return h * 60 >= minMin && b - a > minM ? m / 1000 / h : 0; }
const BORNES = { marche: [1.5, 9], course: [4, 20], velo: [4, 45] };
/** Mélange l'habitude et la sortie du jour ; une vitesse impossible pour ce genre (voiture, pause) est ignorée. */
export const apprend = (genre, avant, v) => (v >= BORNES[genre][0] && v <= BORNES[genre][1] ? Math.round((avant * .6 + v * .4) * 10) / 10 : avant);
