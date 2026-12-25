/**
 * Tracés GPX : lecture, distances, position par rapport au tracé.
 * Lecture sans DOMParser (fonctionne aussi sous Node pour les tests et dans un Worker).
 *
 * Format stocké dans le plan (trace.gpx) :
 *   { name, segments: [[[lon, lat, ele|null], …], …], waypoints: [{ lon, lat, name }],
 *     distance (m), ascent (m) | null, bbox: [ouest, sud, est, nord] }
 */

const R = 6371008.8; // rayon terrestre moyen (m)
const MAX_POINTS = 20000;

export function isGpxText(text) {
  return /<([\w.-]+:)?gpx[\s>]/i.test(text.slice(0, 4096));
}

/** Analyse un fichier GPX (traces trk/trkseg, itinéraires rte, points wpt). Lève une erreur si vide. */
export function parseGpx(text) {
  if (!isGpxText(text)) throw new Error('Ce fichier n’est pas un tracé GPX.');
  const segments = [];
  const waypoints = [];
  let name = null;
  let current = null; // segment en cours
  let point = null; // point en cours (trkpt / rtept / wpt)
  let field = null; // 'name' | 'ele' dont on lit le texte
  let depthTrk = 0;

  // CDATA | commentaire / déclaration | balise | texte
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<[!?][\s\S]*?>|<(\/?)([a-zA-Z0-9_:.-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const txt = m[1] ?? m[6];
    if (txt != null) { // texte
      if (field && point) point[field] = (point[field] ?? '') + txt;
      else if (field === 'name' && name == null) name = decode(txt).trim();
      continue;
    }
    if (m[3] == null) continue; // commentaire, <?xml …?>
    const closing = m[2] === '/', selfClosing = m[5] === '/';
    const tag = m[3].replace(/^.*:/, '').toLowerCase(); // sans préfixe d'espace de noms
    if (!closing) {
      if (tag === 'trk' || tag === 'rte') depthTrk++;
      if (tag === 'trkseg' || tag === 'rte') current = [];
      if (tag === 'trkpt' || tag === 'rtept' || tag === 'wpt') {
        const lat = Number(attr(m[4], 'lat')), lon = Number(attr(m[4], 'lon'));
        point = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
          ? { tag, lat, lon } : null;
        if (selfClosing) { pushPoint(); point = null; }
      }
      if ((tag === 'name' || tag === 'ele' || tag === 'type') && !selfClosing) {
        // le nom du fichier = premier <name> hors point (métadonnées ou trace)
        field = point ? tag : (tag === 'name' && name == null ? 'name' : null);
      }
    } else {
      if (tag === 'name' || tag === 'ele' || tag === 'type') field = null;
      if (tag === 'trkpt' || tag === 'rtept' || tag === 'wpt') { pushPoint(); point = null; }
      if ((tag === 'trkseg' || tag === 'rte') && current) { if (current.length) segments.push(current); current = null; }
      if (tag === 'trk' || tag === 'rte') depthTrk = Math.max(0, depthTrk - 1);
    }
  }

  function pushPoint() {
    if (!point) return;
    const ele = point.ele != null && point.ele.trim() !== '' ? Number(point.ele) : null;
    if (point.tag === 'wpt') {
      waypoints.push({ lon: point.lon, lat: point.lat, name: point.name ? decode(point.name).trim() : null, ...(point.type ? { type: decode(point.type).trim() } : {}) });
    } else {
      if (!current) current = [];
      current.push([point.lon, point.lat, Number.isFinite(ele) ? ele : null]);
    }
  }
  if (current?.length) segments.push(current);

  if (!segments.length && !waypoints.length) throw new Error('Le fichier GPX ne contient aucun tracé.');
  return summarize({ name, segments: thin(segments), waypoints });
}

/** Distance totale, dénivelé positif, emprise. */
export function summarize(gpx) {
  let distance = 0, ascent = 0, hasEle = false;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const extend = (lon, lat) => { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); };
  for (const seg of gpx.segments) {
    let lastEle = null;
    seg.forEach((p, i) => {
      extend(p[0], p[1]);
      if (i) distance += haversine(seg[i - 1], p);
      if (p[2] != null) {
        hasEle = true;
        // seuil de 2 m : le bruit de l'altitude GPS gonfle sinon le dénivelé
        if (lastEle == null) lastEle = p[2];
        else if (Math.abs(p[2] - lastEle) >= 2) { if (p[2] > lastEle) ascent += p[2] - lastEle; lastEle = p[2]; }
      }
    });
  }
  for (const p of gpx.waypoints) extend(p.lon, p.lat);
  return { ...gpx, distance, ascent: hasEle ? Math.round(ascent) : null, bbox: [w, s, e, n] };
}

/** Allège les très gros tracés : garde un point tous les ~2 m au-delà de MAX_POINTS. */
function thin(segments) {
  const total = segments.reduce((s, seg) => s + seg.length, 0);
  if (total <= MAX_POINTS) return segments;
  const minStep = 2 * (total / MAX_POINTS);
  return segments.map((seg) => seg.filter((p, i) => i === 0 || i === seg.length - 1 || haversine(seg[i - 1], p) >= minStep || i % Math.ceil(total / MAX_POINTS) === 0));
}

export function haversine(a, b) {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad, dLon = (b[0] - a[0]) * toRad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Position par rapport au tracé : distance au point le plus proche (m)
 * et distance restante jusqu'à l'arrivée en suivant le tracé (m).
 */
export function trackPosition(gpx, lon, lat) {
  const kx = Math.cos(lat * Math.PI / 180) * R * Math.PI / 180, ky = R * Math.PI / 180;
  let best = { meters: Infinity, along: 0 };
  let along = 0;
  for (const seg of gpx.segments) {
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1], b = seg[i];
      const ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, bx = (b[0] - lon) * kx, by = (b[1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      const segLen = haversine(a, b);
      if (d < best.meters) best = { meters: d, along: along + t * segLen };
      along += segLen;
    }
    if (seg.length === 1) {
      const d = haversine(seg[0], [lon, lat]);
      if (d < best.meters) best = { meters: d, along };
    }
  }
  return { meters: best.meters, remaining: Math.max(0, gpx.distance - best.along) };
}

/** GeoJSON pour MapLibre : lignes du tracé, départ / arrivée, points d'intérêt. */
export function gpxGeoJSON(gpx) {
  const features = gpx.segments.map((seg) => ({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: seg.map((p) => [p[0], p[1]]) } }));
  const first = gpx.segments[0]?.[0], lastSeg = gpx.segments[gpx.segments.length - 1], last = lastSeg?.[lastSeg.length - 1];
  if (first) features.push(pt(first, 'start'));
  if (last && last !== first) features.push(pt(last, 'end'));
  for (const w of gpx.waypoints) features.push({ type: 'Feature', properties: { kind: 'wpt', name: w.name ?? '' }, geometry: { type: 'Point', coordinates: [w.lon, w.lat] } });
  return { type: 'FeatureCollection', features };
}
const pt = (p, kind) => ({ type: 'Feature', properties: { kind }, geometry: { type: 'Point', coordinates: [p[0], p[1]] } });

/** Lit un fichier choisi par l'utilisateur. */
export async function readGpxFile(file) {
  if (file.size > 30e6) throw new Error('Fichier trop volumineux (30 Mo maximum).');
  return parseGpx(await file.text());
}

/** Petite image d'aperçu d'un tracé (plan sans photo). */
export async function gpxThumbnail(gpx, w = 480, h = 360) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4eedf';
  ctx.fillRect(0, 0, w, h);
  const merc = (lon, lat) => [lon * Math.PI / 180, Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))];
  const [x0, y0] = merc(gpx.bbox[0], gpx.bbox[1]), [x1, y1] = merc(gpx.bbox[2], gpx.bbox[3]);
  const k = Math.min((w * 0.84) / Math.max(1e-9, x1 - x0), (h * 0.84) / Math.max(1e-9, y1 - y0));
  const ox = (w - (x1 - x0) * k) / 2, oy = (h - (y1 - y0) * k) / 2;
  const toPx = (p) => { const [x, y] = merc(p[0], p[1]); return [ox + (x - x0) * k, h - (oy + (y - y0) * k)]; };
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [color, width] of [['#ffffff', 9], ['#e8710a', 5]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const seg of gpx.segments) {
      ctx.beginPath();
      seg.forEach((p, i) => { const [x, y] = toPx(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    }
  }
  const first = gpx.segments[0]?.[0];
  if (first) { const [x, y] = toPx(first); ctx.fillStyle = '#188038'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); }
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  c.width = c.height = 0;
  return blob;
}

const attr = (s, name) => (new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`).exec(s) || [])[1];
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d)).replace(/&amp;/g, '&');
