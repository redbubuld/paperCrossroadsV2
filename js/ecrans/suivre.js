/** Suivre un plan sur le terrain : position, distance restante, prochain point, sortie du tracé. */
import { T, distance, duree, altitudeTxt } from '../langues.js';
import * as P from '../plans.js';
import { reglages } from '../base.js';
import { aller } from '../chemin.js';
import { rond, ic, esc, past, enLigne, $, toast, OSM, relief, B, O } from '../ui.js';
import { creeCarte } from '../carte.js';
import { watchGps, Compass, keepScreenOn } from '../capteurs.js';
import { avancement, profil, progression, montee } from '../calc/trace.js';
import { caler } from '../calc/calage.js';
import { invertMatrix, lonLatToPixel } from '../calc/georef.js';
import { typePoi } from '../pois.js';
import { montreSur } from './creation.js';
import { garde } from '../horsligne.js';

/** Distance entre la position et le bord du plan, en mètres (0 si on est dessus). */
export function horsPlan(p, lon, lat) { const f = caler(p), i = f && invertMatrix(f.matrix); if (!i) return 0; const q = lonLatToPixel(i, lon, lat), dx = Math.max(0, -q.x, q.x - p.taille.l), dy = Math.max(0, -q.y, q.y - p.taille.h); return Math.hypot(dx, dy) * f.metersPerPixel; }

export default {
  suivre: { onglet: 'plans', large: 1, html: (id) => { const p = P.plan(id); return `<div class="zone" id="zn"><div class="fl-a pilule">${rond('arrow_back', T('Retour'), { k: 'nu', fait: 'retour:plans' })}<b>${p ? esc(p.nom) : ''}</b>${rond('more_vert', T('Actions'), { k: 'nu', fait: 'menu:' + id })}</div><div class="fl-a" id="alerte" aria-live="polite"></div>
    <div class="fl-a colonne nav-b">${rond('my_location', T('Me centrer'), { k: 'ombre', f: 1, fait: 'centre', id: 'bcentre' })}${rond('explore', T('Tourner la carte avec moi'), { k: 'ombre', fait: 'boussole', id: 'bcap' })}${rond('zoom_out_map', T('Voir le plan entier'), { k: 'ombre', fait: 'entier' })}${rond('layers', T('Calques'), { k: 'ombre', fait: 'calques:' + id })}</div>
    <div class="fl-a bas-nav"><div class="panneau" id="info"></div></div>${OSM}</div>`; },
    apres(id) {
      const p = P.plan(id); if (!p) { aller('plans'); return; } let C, mort = false, pos = null, etat = 'cherche', cap = null, suit = false, tourne = false, premier = true, ou = null, route = []; const tr = p.gpx?.segments.length ? p.gpx : null, pr = tr && profil(tr), etapes = tr ? tr.waypoints.map((w) => ({ w, d: avancement(tr, w.lon, w.lat) })).sort((a, b) => a.d - b.d) : [];
      /* le rythme vient du chemin fait ici, à pied comme à vélo : rien n'est affiché tant qu'il n'est pas connu */
      const avance = (e) => { if (!tr) return; const s = progression(tr, pos.longitude, pos.latitude, ou?.fait || 0, pos.accuracy); ou = s; if (s.metres > 200 || pos.accuracy > 60) return; const t = e.timestamp || Date.now(); route.push([t, s.fait]); while (route.length > 2 && t - route[0][0] > 12e5) route.shift(); };
      const reste = (d) => { if (route.length < 2) return 0; const [a, b] = [route[0], route.at(-1)], min = (b[0] - a[0]) / 6e4, m = b[1] - a[1]; return min >= 4 && m > 150 ? d / (m / min) : 0; };
      const info = () => { if (mort) return; const z = $('#info');
        let html; const gps = (i, a, b) => `<div class="rang">${past(i, B)}<div class="grow"><b>${a}</b><div class="gris petit">${b}</div></div></div>`;
        if (!pos) html = etat === 'refus' ? gps('location_disabled', T('Position refusée'), T('Autorisez la localisation pour ce site dans les réglages du navigateur.')) : gps('location_disabled', T('Recherche du GPS…'), T('Mettez-vous à découvert.'));
        else if (!tr) html = gps('my_location', T('GPS précis à {d}', { d: distance(Math.max(5, pos.accuracy)) }), T('Plan sans GPX'));
        else { const loin = ou.metres > 500, fait = ou.fait, restant = Math.max(0, tr.distance - fait), min = loin ? 0 : reste(restant), haut = pr ? montee(pr, loin ? 0 : fait) : 0, n = !loin && etapes.find((e) => e.d > fait + 25), y = n && typePoi(n.w);
          html = `<div class="rang">${y ? past(y.icone, y.couleur) : past('route', O)}<div class="grow"><div class="gris petit">${n ? `${T('Prochain point')} : ${esc(n.w.name || y.nom)}` : (loin ? T('Longueur du tracé') : T('Restant'))}</div><div class="gros">${distance(n ? n.d - fait : loin ? tr.distance : restant)}</div></div>${n ? `<div><div class="gris petit">${T('Restant')}</div><b>${distance(restant)}</b></div>` : ''}</div>${pr ? relief(pr, 44, loin ? -1 : fait / (tr.distance || 1)) : ''}<div class="gris petit entre"><span>${[min ? T('Environ {d}', { d: duree(min) }) : '', haut >= 10 ? T('Montée {d}', { d: altitudeTxt(haut) }) : ''].filter(Boolean).join(' · ')}</span><span>${T('GPS précis à {d}', { d: distance(Math.max(5, pos.accuracy)) })}</span></div>`; }
        z.innerHTML = html;
        const a = []; if (pos) { const loin = tr ? ou.metres : horsPlan(p, pos.longitude, pos.latitude); if (loin > Math.max(tr ? 40 : 1, pos.accuracy * 1.2)) a.push(`<span class="et j">${ic('wrong_location')}${tr ? T('À {d} du tracé', { d: distance(loin) }) : T('À {d} du plan', { d: distance(loin) })}</span>`); }
        if (!enLigne()) a.push(`<span class="etiq pos">${ic('airplanemode_active', 's')}${garde(p)?.etat === 'ok' ? T('Sans réseau, carte gardée') : T('Sans réseau, carte non téléchargée')}</span>`); $('#alerte').innerHTML = a.join(''); };
      const bouge = (d = 600) => { if (C && pos) C.m.easeTo({ center: [pos.longitude, pos.latitude], ...(tourne && cap != null ? { bearing: cap } : {}), ...(C.m.getZoom() < 13 ? { zoom: 15 } : {}), offset: innerWidth < 900 && innerHeight > 480 ? [0, -50] : [0, 0], duration: d }); };
      const surPos = (e) => { pos = e.coords; etat = 'ok'; if (C) { if (cap == null && pos.heading != null && pos.speed > .7) C.position(pos, pos.heading); else C.position(pos, cap); } avance(e); info(); if (suit) bouge(); else if (premier && C && pos.accuracy < 2000) { premier = false; const b = P.emprise(p), dedans = b && pos.longitude > b[0] - .02 && pos.longitude < b[2] + .02 && pos.latitude > b[1] - .02 && pos.latitude < b[3] + .02; if (dedans) { suit = true; bouge(); marque(); } } };
      const marque = () => { $('#bcentre')?.classList.toggle('actif', suit); $('#bcap')?.classList.toggle('actif', tourne); };
      const stop = watchGps(surPos, (e) => { if (e?.code === 1) etat = 'refus'; if (e?.code === 1 || !pos) info(); }), veille = reglages.allume ? keepScreenOn() : () => {};
      let vu = 0; const boussole = new Compass((h) => { if (cap != null && Date.now() - vu < 90) return; vu = Date.now(); cap = h; if (pos && C) { C.position(pos, cap); if (tourne && suit) bouge(200); } }); if (!boussole.needsPermission) boussole.start();
      const reseau = () => info(); addEventListener('online', reseau); addEventListener('offline', reseau);
      creeCarte($('#zn'), { b: P.emprise(p), marge: 60 }).then(async (c) => { if (mort || !c) return c?.detruit(); C = c; montreSur(c); if (P.aPhoto(p)) { c.m.setMaxZoom(20); } await c.plan(p, { reglable: true }); if (mort) return; c.m.on('dragstart', () => { suit = false; marque(); }); if (pos) surPos({ coords: pos, timestamp: Date.now() }); }).catch((e) => { console.warn(e); toast(T('La carte ne s’affiche pas sur cet appareil.')); });
      info(); this.actions = {
        entier: () => { suit = tourne = false; marque(); if (C) { C.m.easeTo({ bearing: 0, duration: 0 }); C.cadre(P.emprise(p), { padding: { top: 90, bottom: 170, left: 30, right: 80 } }); } },
        centre: () => { if (boussole.needsPermission) boussole.start(); if (!pos) return toast(etat === 'refus' ? T('Position refusée') : T('Position pas encore connue')); suit = true; bouge(); marque(); },
        boussole: async () => { if (tourne) { tourne = false; C?.m.easeTo({ bearing: 0 }); marque(); return toast(T('Nord en haut')); } await boussole.start(); await new Promise((ok) => setTimeout(ok, 400)); if (mort) return; if (cap == null) { C?.m.easeTo({ bearing: 0 }); return toast(T('Pas de boussole ici : nord en haut')); } tourne = true; suit = !!pos; bouge(); marque(); toast(T('La carte tourne avec vous')); } };
      return () => { mort = true; stop(); veille(); boussole.stop(); removeEventListener('online', reseau); removeEventListener('offline', reseau); montreSur(null); C?.detruit(); };
    } },
};
