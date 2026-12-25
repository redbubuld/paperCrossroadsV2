/** La carte : fond OpenStreetMap, photo posée dessus, tracé, points d'intérêt, position. */
import { CONFIG } from '../config.js';
import { reglages, regle } from './base.js';
import { caler, traitSurCarte } from './calc/calage.js';
import { imageCornersLonLat, planUpBearing } from './calc/georef.js';
import { aPhoto, emprise, fichier } from './plans.js';
import { langue } from './langues.js';
import { typePoi } from './pois.js';
import { tuileGardee } from './horsligne.js';
import { bornes } from './calc/trace.js';

let lib;
const chargeLib = () => (lib ??= new Promise((ok, ko) => {
  const s = document.createElement('script'), l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'lib/maplibre-gl.css'; s.src = 'lib/maplibre-gl.js';
  s.onload = () => { window.maplibregl.addProtocol('pcr', lisRessource); ok(window.maplibregl); }; s.onerror = () => { lib = null; ko(new Error('carte')); }; document.head.append(l, s);
}));

/* ---- tuiles et polices : d'abord ce qui est gardé sur l'appareil, sinon le réseau ---- */
const clePolice = (p) => `${location.origin}/pcr-police/${encodeURIComponent(p)}`;
export async function tuile(z, x, y, signal) {
  const g = await tuileGardee(+z, +x, +y); if (g) return g; const r = await fetch(`${CONFIG.tuiles}/${z}/${x}/${y}`, { signal });
  if (r.status === 404 || r.status === 204) return new ArrayBuffer(0); if (!r.ok) throw Object.assign(new Error(String(r.status)), { statut: r.status }); return r.arrayBuffer();
}
async function police(nom, signal) {
  const g = await caches.match(clePolice(nom)).catch(() => null); if (g) return g.arrayBuffer();
  const r = await fetch(`${CONFIG.polices}/${nom}`, { signal }); if (!r.ok) throw new Error(String(r.status));
  const b = await r.arrayBuffer(); try { await (await caches.open('lettres')).put(clePolice(nom), new Response(b)); } catch { /* sans stockage, la police reste en ligne */ } return b;
}
/** Lettres utiles hors ligne : latin, grec, cyrillique, arménien, hébreu, arabe, indiens, thaï, géorgien, symboles. */
export const polices = () => Promise.all([0, 256, 512, 768, 1024, 1280, 1536, 2304, 3584, 4096, 7680, 7936, 8192, 9472].map((n) => police(`${LETTRES}/${n}-${n + 255}.pbf`).catch(() => {})));
const LETTRES = 'noto_sans_regular';
async function lisRessource({ url }, abandon) {
  const [, genre, reste] = url.match(/^pcr:\/\/(\w+)\/(.*)$/);
  return { data: genre === 'police' ? await police(decodeURIComponent(reste), abandon.signal) : await tuile(...reste.split('/'), abandon.signal) };
}

const RUES = ['unclassified', 'residential', 'living_street', 'service', 'pedestrian', 'tertiary', 'busway'], ROUTES = ['motorway', 'trunk', 'primary', 'secondary'];
/* ---- dessin du fond, aux couleurs de l'app ---- */
function style(sombre) {
  const c = sombre ? { bg: '#1d221c', bois: '#25382a', pre: '#212b1f', eau: '#1d3a52', route: '#4b524a', bord: '#141814', grande: '#6b6247', sentier: '#c0a477', texte: '#c3cbbf', halo: '#1a1e19', bati: '#2a302a', ville: '#232823', texteau: '#7fa8c9', rail: '#5a625a', fronti: '#7b7f78' }
    : { bg: '#f3f4ec', bois: '#cfe5c4', pre: '#e2edd5', eau: '#aad3f2', route: '#ffffff', bord: '#cfcabb', grande: '#fbdf9c', sentier: '#8a673b', texte: '#3f473a', halo: '#fbfbf6', bati: '#dedbd0', ville: '#ebeae2', texteau: '#33658a', rail: '#a5a79f', fronti: '#a08aa0' };
  const nl = `name_${langue()}`, nom = ['case', ['!=', ['coalesce', ['get', nl], ''], ''], ['get', nl], ['coalesce', ['get', 'name'], '']], cl = (...l) => ['in', ['get', 'kind'], ['literal', l]], ep = (...l) => ['interpolate', ['exponential', 1.5], ['zoom'], ...l];
  const s = (id, sl, type, paint, o = {}) => ({ id, type, source: 'osm', 'source-layer': sl, paint, ...o });
  const txt = (id, sl, taille, o = {}, l = {}, p = {}) => s(id, sl, 'symbol', { 'text-color': c.texte, 'text-halo-color': c.halo, 'text-halo-width': 1.6, ...p }, { ...o, layout: { 'text-field': nom, 'text-font': [LETTRES], 'text-size': taille, 'text-max-width': 8, ...l } });
  const rond = { 'line-cap': 'round', 'line-join': 'round' };
  return { version: 8, glyphs: 'pcr://police/{fontstack}/{range}.pbf', sources: { osm: { type: 'vector', tiles: ['pcr://tuile/{z}/{x}/{y}'], maxzoom: 14 }, relief: { type: 'raster-dem', tiles: [`${CONFIG.altitude}/{z}/{x}/{y}.png`], encoding: 'terrarium', tileSize: 256, maxzoom: 13 } }, layers: [
    { id: 'fond', type: 'background', paint: { 'background-color': c.bg } },
    s('ville', 'land', 'fill', { 'fill-color': c.ville }, { filter: cl('residential', 'commercial', 'industrial', 'retail', 'garages', 'railway', 'quarry', 'brownfield') }),
    s('pre', 'land', 'fill', { 'fill-color': c.pre }, { filter: cl('grass', 'grassland', 'meadow', 'heath', 'scrub', 'marsh', 'bog', 'swamp', 'wet_meadow', 'reedbed', 'orchard', 'vineyard', 'park', 'garden', 'golf_course', 'village_green', 'recreation_ground', 'cemetery', 'grave_yard', 'allotments', 'plant_nursery') }),
    s('bois', 'land', 'fill', { 'fill-color': c.bois }, { filter: cl('forest', 'wood') }),
    s('sable', 'land', 'fill', { 'fill-color': sombre ? '#35321f' : '#f3e8c6' }, { filter: cl('sand', 'beach') }), s('roche', 'land', 'fill', { 'fill-color': sombre ? '#2a2b29' : '#e6e4dc' }, { filter: cl('bare_rock', 'scree', 'shingle') }),
    s('mer', 'ocean', 'fill', { 'fill-color': c.eau }), s('eau', 'water_polygons', 'fill', { 'fill-color': c.eau }, { filter: ['!=', ['get', 'kind'], 'glacier'] }), s('glace', 'water_polygons', 'fill', { 'fill-color': sombre ? '#39424a' : '#eef6fa' }, { filter: cl('glacier') }),
    { id: 'ombrage', type: 'hillshade', source: 'relief', minzoom: 8, paint: { 'hillshade-exaggeration': sombre ? .35 : .28, 'hillshade-shadow-color': sombre ? '#000' : '#5d5a45', 'hillshade-highlight-color': sombre ? '#3b443a' : '#fff', 'hillshade-accent-color': sombre ? '#000' : '#8c8a6c' } },
    s('riviere', 'water_lines', 'line', { 'line-color': c.eau, 'line-width': ep(8, .5, 12, 1.4, 16, 5) }, { filter: ['!=', ['get', 'tunnel'], true], layout: rond }),
    s('bati', 'buildings', 'fill', { 'fill-color': c.bati }, { minzoom: 14 }),
    s('frontiere', 'boundaries', 'line', { 'line-color': c.fronti, 'line-width': ['case', ['==', ['get', 'admin_level'], 2], 1.6, .8], 'line-dasharray': [4, 3] }, { filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], true]] }),
    s('rail', 'streets', 'line', { 'line-color': c.rail, 'line-width': ep(10, .6, 16, 2.4), 'line-dasharray': [6, 2] }, { filter: ['all', cl('rail', 'light_rail', 'narrow_gauge', 'tram'), ['!=', ['get', 'tunnel'], true]], minzoom: 10 }),
    s('sentier', 'streets', 'line', { 'line-color': c.sentier, 'line-width': ep(12, .9, 16, 2.6), 'line-dasharray': [3, 1.6] }, { filter: cl('path', 'footway', 'steps', 'bridleway', 'cycleway'), minzoom: 12, layout: { 'line-join': 'round' } }),
    s('piste', 'streets', 'line', { 'line-color': c.sentier, 'line-width': ep(12, 1, 16, 3.4), 'line-dasharray': [6, 1.4] }, { filter: cl('track'), minzoom: 11, layout: { 'line-join': 'round' } }),
    s('rue-b', 'streets', 'line', { 'line-color': c.bord, 'line-width': ep(11, 1.2, 14, 4, 18, 20) , 'line-opacity': ['case', ['==', ['get', 'tunnel'], true], .3, 1]}, { filter: cl(...RUES), minzoom: 11, layout: rond }),
    s('route-b', 'streets', 'line', { 'line-color': c.bord, 'line-width': ep(6, 1, 10, 3.4, 14, 8, 18, 26) , 'line-opacity': ['case', ['==', ['get', 'tunnel'], true], .3, 1]}, { filter: cl(...ROUTES), minzoom: 6, layout: rond }),
    s('rue', 'streets', 'line', { 'line-color': c.route, 'line-width': ep(11, .6, 14, 2.6, 18, 17) , 'line-opacity': ['case', ['==', ['get', 'tunnel'], true], .3, 1]}, { filter: cl(...RUES), minzoom: 11, layout: rond }),
    s('route', 'streets', 'line', { 'line-color': ['match', ['get', 'kind'], ['motorway', 'trunk', 'primary'], c.grande, c.route], 'line-width': ep(6, .5, 10, 2.2, 14, 6, 18, 22) , 'line-opacity': ['case', ['==', ['get', 'tunnel'], true], .3, 1]}, { filter: cl(...ROUTES), minzoom: 6, layout: rond }),
    txt('n-eau', 'water_polygons_labels', 12, {}, {}, { 'text-color': c.texteau }), txt('n-riviere', 'water_lines_labels', 11, { minzoom: 13 }, { 'symbol-placement': 'line' }, { 'text-color': c.texteau }),
    txt('n-rue', 'street_labels', 11, { minzoom: 14 }, { 'symbol-placement': 'line' }),
    txt('sommet', 'mountain_peaks', 11, { minzoom: 11, filter: ['!=', ['coalesce', ['get', 'name'], ''], ''] }, { 'text-field': ['concat', '▲ ', nom, ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']] }),
    txt('hameau', 'place_labels', 12, { filter: cl('hamlet', 'isolated_dwelling', 'farm', 'locality', 'neighbourhood', 'suburb', 'quarter'), minzoom: 12 }), txt('village', 'place_labels', ['interpolate', ['linear'], ['zoom'], 9, 11, 14, 16], { filter: cl('village'), minzoom: 9 }),
    txt('bourg', 'place_labels', ['interpolate', ['linear'], ['zoom'], 6, 11, 14, 19], { filter: cl('town'), minzoom: 6 }), txt('cite', 'place_labels', ['interpolate', ['linear'], ['zoom'], 3, 11, 12, 22], { filter: cl('city', 'capital', 'state_capital'), minzoom: 3 }),
    txt('pays', 'boundary_labels', ['interpolate', ['linear'], ['zoom'], 1, 10, 6, 18], { filter: ['==', ['get', 'admin_level'], 2], maxzoom: 7 }),
  ] };
}

const lignes = (l) => ({ type: 'FeatureCollection', features: l.filter((x) => x.length > 1).map((x) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: x.map((p) => [p[0], p[1]]) } })) });
function cercle(lon, lat, r) { const c = []; for (let i = 0; i <= 48; i++) { const a = i / 24 * Math.PI; c.push([lon + r * Math.cos(a) / (111320 * Math.cos(lat * Math.PI / 180)), lat + r * Math.sin(a) / 110540]); } return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [c] } }; }
export const icone = (nom) => { const s = document.createElement('span'); s.className = 'ms f'; s.setAttribute('aria-hidden', 'true'); s.textContent = nom; return s; };
const boiteDe = (b) => [[b[0], b[1]], [b[2], b[3]]];

/** Vue de départ : dernier endroit regardé, sinon l'Europe de l'Ouest. */
const vueInitiale = () => reglages.vue || { center: [4.5, 49.5], zoom: 5 };

export async function creeCarte(boite, { b, marge = 40, options = {} } = {}) {
  const gl = await chargeLib(); if (!boite.isConnected) return null;
  const sombre = document.documentElement.dataset.theme === 'dark' && !options.clair;
  const m = new gl.Map({ container: boite, style: style(sombre), attributionControl: false, pitchWithRotate: false, touchPitch: false, maxZoom: 19, fadeDuration: 150, ...(b ? { bounds: boiteDe(b), fitBoundsOptions: { padding: marge, maxZoom: 15 } } : vueInitiale()), ...options });
  if (window.__essai) window.__carte = m;
  const C = { m, gl, marques: [], opacite: reglages.opacite, coupe: false };
  m.on('error', () => { C.coupe = !navigator.onLine; }); /* tuile absente : la carte reste utilisable */
  const revient = () => { m.refreshTiles?.('osm'); }; addEventListener('online', revient);
  await new Promise((ok) => (m.isStyleLoaded() ? ok() : m.once('style.load', ok))); if (!boite.isConnected) { removeEventListener('online', revient); m.remove(); return null; }
  const vide = lignes([]), rond = { 'line-cap': 'round', 'line-join': 'round' };
  m.addSource('trace', { type: 'geojson', data: vide }); m.addSource('trait', { type: 'geojson', data: vide }); m.addSource('attente', { type: 'geojson', data: vide }); m.addSource('precision', { type: 'geojson', data: vide });
  m.addLayer({ id: 'trait-b', type: 'line', source: 'trait', layout: rond, paint: { 'line-color': '#fff', 'line-width': 9, 'line-opacity': .85 } }); m.addLayer({ id: 'trait-l', type: 'line', source: 'trait', layout: rond, paint: { 'line-color': '#c62828', 'line-width': 5 } });
  m.addLayer({ id: 'trace-b', type: 'line', source: 'trace', layout: rond, paint: { 'line-color': '#fff', 'line-width': 8 } }); m.addLayer({ id: 'trace-l', type: 'line', source: 'trace', layout: rond, paint: { 'line-color': '#e8710a', 'line-width': 5 } });
  { /* petites flèches blanches : le sens du parcours */
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(11, 7); g.lineTo(21, 16); g.lineTo(11, 25); g.strokeStyle = '#fff'; g.stroke(); m.addImage('sens', g.getImageData(0, 0, 32, 32), { pixelRatio: 2.9 });
    m.addLayer({ id: 'trace-s', type: 'symbol', source: 'trace', minzoom: 11, layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': 'sens', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    m.addSource('bouts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); m.addLayer({ id: 'bouts-l', type: 'circle', source: 'bouts', paint: { 'circle-radius': 7, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
  }
  m.addLayer({ id: 'attente-l', type: 'line', source: 'attente', paint: { 'line-color': '#e8710a', 'line-width': 4, 'line-dasharray': [1.5, 1.5] } });
  m.addLayer({ id: 'precision-l', type: 'fill', source: 'precision', paint: { 'fill-color': '#1a73e8', 'fill-opacity': .14 } });

  /* bornes kilométriques : de plus en plus serrées quand on s'approche */
  m.addSource('bornes', { type: 'geojson', data: vide }); for (const [r, z0, z1] of [[10, 9, 11], [5, 11, 12.6], [1, 12.6, 24]]) m.addLayer({ id: 'bornes-' + r, type: 'symbol', source: 'bornes', minzoom: z0, maxzoom: z1, filter: ['==', ['%', ['get', 'n'], r], 0], layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': [LETTRES], 'text-size': 12, 'text-padding': 6, 'icon-image': 'borne', 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 1, 5] }, paint: { 'text-color': '#7a3a00' } });
  { const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.strokeStyle = '#e8710a'; g.lineWidth = 3; g.beginPath(); g.roundRect(3, 3, 34, 34, 13); g.fill(); g.stroke(); m.addImage('borne', g.getImageData(0, 0, 40, 40), { pixelRatio: 2, stretchX: [[17, 23]], stretchY: [[17, 23]], content: [8, 8, 32, 32] }); }
  C.bornes = (g) => m.getSource('bornes').setData({ type: 'FeatureCollection', features: g?.segments.length ? bornes(g, reglages.miles ? 1609.344 : 1000).map((q) => ({ type: 'Feature', properties: { n: q.n }, geometry: { type: 'Point', coordinates: [q.lon, q.lat] } })) : [] });
  /* lieux utiles : un petit rond de couleur avec son dessin */
  m.addSource('utiles', { type: 'geojson', data: vide }); m.addLayer({ id: 'utiles-l', type: 'symbol', source: 'utiles', layout: { 'icon-image': ['concat', 'u-', ['get', 'genre']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, .7, 14, 1], 'icon-padding': 1, 'symbol-sort-key': ['get', 'rang'], 'text-field': ['step', ['zoom'], '', 15, ['get', 'nom']], 'text-font': [LETTRES], 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': sombre ? '#c3cbbf' : '#3f473a', 'text-halo-color': sombre ? '#1a1e19' : '#fbfbf6', 'text-halo-width': 1.6 } });
  C.utiles = async (l, genres, clic) => {
    await document.fonts.load('500 24px "Material Symbols Rounded"', 'wc').catch(() => {}); if (C.mort) return; const c = document.createElement('canvas'); c.width = c.height = 60; const g = c.getContext('2d', { willReadFrequently: true });
    for (const q of genres) if (!m.hasImage('u-' + q.id)) { g.clearRect(0, 0, 60, 60); g.beginPath(); g.arc(30, 30, 26, 0, 7); g.fillStyle = q.couleur; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = '500 32px "Material Symbols Rounded"'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(q.icone, 30, 46); m.addImage('u-' + q.id, g.getImageData(0, 0, 60, 60), { pixelRatio: 2.4 }); }
    m.getSource('utiles').setData({ type: 'FeatureCollection', features: l.map((q, i) => ({ type: 'Feature', properties: { i, genre: q.genre, nom: q.nom, rang: genres.findIndex((x) => x.id === q.genre) }, geometry: { type: 'Point', coordinates: [q.lon, q.lat] } })) });
    if (!C.clicUtiles && clic) { m.on('click', 'utiles-l', (e) => { e.preventDefault(); C.clicUtiles(e.features[0].properties.i); }); m.on('mouseenter', 'utiles-l', () => { m.getCanvas().style.cursor = 'pointer'; }); m.on('mouseleave', 'utiles-l', () => { m.getCanvas().style.cursor = ''; }); } C.clicUtiles = clic;
  };
  /** Petit repère sur le tracé, quand on suit le profil du doigt. */
  C.curseur = (p) => { if (!p) { C.index?.remove(); C.index = null; return; } if (!C.index) { const e = document.createElement('div'); e.className = 'index'; C.index = new gl.Marker({ element: e }).setLngLat([p[0], p[1]]).addTo(m); } C.index.setLngLat([p[0], p[1]]); };
  /** Appui long (téléphone) ou clic droit (ordinateur). */
  C.appuiLong = (f) => {
    let t = null, fait = 0; const stop = () => { clearTimeout(t); t = null; }, va = (l) => { if (Date.now() - fait < 800) return; fait = Date.now(); f(l); };
    m.on('contextmenu', (e) => { e.preventDefault(); va(e.lngLat); }); m.on('touchstart', (e) => { stop(); if (e.points.length === 1) t = setTimeout(() => { t = null; va(e.lngLat); }, 600); }); for (const n of ['touchend', 'touchcancel', 'touchmove', 'dragstart', 'zoomstart']) m.on(n, stop);
  };

  C.trace = (l) => m.getSource('trace').setData(lignes(l)); C.bouts = (l) => { const s = l.filter((q) => q.length > 1), a = s[0]?.[0], z = s.at(-1)?.at(-1), pt = (p, c) => ({ type: 'Feature', properties: { c }, geometry: { type: 'Point', coordinates: [p[0], p[1]] } }), boucle = a && Math.hypot((a[0] - z[0]) * 70000, (a[1] - z[1]) * 111000) < 60; m.getSource('bouts').setData({ type: 'FeatureCollection', features: a ? [...(boucle ? [] : [pt(z, '#c62828')]), pt(a, '#17713a')] : [] }); }; C.attente = (l) => m.getSource('attente').setData(lignes(l)); C.trait = (l) => m.getSource('trait').setData(lignes(l));
  /** Pose la photo redressée selon le calage ; sans calage, la retire. */
  C.photo = (url, f, taille) => {
    if (!url || !f) { if (m.getLayer('photo')) { m.removeLayer('photo'); m.removeSource('photo'); } C.image = null; return; }
    const coins = imageCornersLonLat(f.matrix, taille.l, taille.h).map((c) => [c[0], c[1]]);
    if (m.getSource('photo') && C.image === url) m.getSource('photo').setCoordinates(coins);
    else { if (m.getLayer('photo')) { m.removeLayer('photo'); m.removeSource('photo'); } m.addSource('photo', { type: 'image', url, coordinates: coins }); m.addLayer({ id: 'photo', type: 'raster', source: 'photo', paint: { 'raster-opacity': C.opacite / 100, 'raster-fade-duration': 0 } }, 'trait-b'); C.image = url; }
  };
  C.pois = (l, o = {}) => { C.marques.forEach((x) => x.remove()); C.marques = l.slice(0, 400).map((w, i) => { const t = typePoi(w), e = document.createElement(o.clic ? 'button' : 'div'); e.className = 'poi'; e.style.setProperty('--c', t.couleur); e.title = w.name || t.nom; if (o.clic) { e.setAttribute('aria-label', e.title); e.addEventListener('click', (v) => { v.stopPropagation(); o.clic(i); }); } e.append(icone(t.icone)); return new gl.Marker({ element: e }).setLngLat([w.lon, w.lat]).addTo(m); }); C.calques(); };
  C.calques = () => {
    const k = reglages.calques, v = (id, on) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    for (const l of m.getStyle().layers) if (l.source === 'osm' || l.source === 'relief') v(l.id, k.carte || !C.reglable); if (m.getLayer('photo')) m.setPaintProperty('photo', 'raster-opacity', C.opacite / 100);
    v('photo', k.papier || !C.reglable); for (const id of ['trace-b', 'trace-l', 'trace-s', 'bouts-l', 'bornes-10', 'bornes-5', 'bornes-1', 'trait-b', 'trait-l']) v(id, k.trace || !C.reglable); C.marques.forEach((x) => { x.getElement().hidden = C.reglable && !k.pois; });
  };
  C.regleOpacite = (o) => { C.opacite = o; if (m.getLayer('photo')) m.setPaintProperty('photo', 'raster-opacity', o / 100); };
  /** Tout ce qu'un plan contient, d'un coup. `reglable` : les calques choisis par l'utilisateur s'appliquent. */
  C.plan = async (p, { reglable = false } = {}) => {
    C.reglable = reglable; const f = aPhoto(p) && caler(p);
    if (f) { const blob = await fichier(p.id, 'plan'); if (C.mort) return; if (blob) { C.libere?.(); const u = URL.createObjectURL(blob); C.libere = () => URL.revokeObjectURL(u); C.photo(u, f, p.taille); } } else C.photo(null);
    C.trace(p.gpx ? p.gpx.segments : []); C.bouts(p.gpx ? p.gpx.segments : []); C.bornes(p.gpx); C.trait(!p.gpx && p.trait && f ? traitSurCarte(p) : []); C.pois(p.gpx?.waypoints || []); C.calques();
  };
  C.cadre = (b2, o = {}) => b2 && m.fitBounds(boiteDe(b2), { padding: marge, maxZoom: 16, duration: 400, ...o });
  C.position = (pos, cap) => {
    if (!pos) { C.moi?.remove(); C.moi = null; m.getSource('precision').setData(vide); return; }
    if (!C.moi) { const e = document.createElement('div'); e.className = 'moi'; e.innerHTML = '<i></i><b></b>'; C.moi = new gl.Marker({ element: e, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([pos.longitude, pos.latitude]).addTo(m); }
    C.moi.setLngLat([pos.longitude, pos.latitude]); C.moi.getElement().classList.toggle('cap', cap != null); if (cap != null) C.moi.setRotation(cap);
    m.getSource('precision').setData(pos.accuracy > 8 ? cercle(pos.longitude, pos.latitude, Math.min(5000, pos.accuracy)) : vide);
  };
  C.sensPlan = (p) => { const f = caler(p); return f ? planUpBearing(f.matrix) : 0; };
  C.detruit = () => { if (C.mort) return; C.mort = true; if (!options.clair && m.getZoom() > 7) regle({ vue: { center: m.getCenter().toArray(), zoom: Math.min(14, m.getZoom()) } }); removeEventListener('online', revient); C.libere?.(); m.remove(); };
  return C;
}
export { emprise };
