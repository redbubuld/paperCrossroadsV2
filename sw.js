/* L'app complète est gardée sur l'appareil : elle s'ouvre sans réseau. Changer VERSION à chaque mise en ligne. */
const VERSION = 'app-2.2.0';
const FICHIERS = [
  './',
  'config.js',
  'icones/icone-180.png',
  'icones/icone-192.png',
  'icones/icone-512.png',
  'icones/icone-pleine-512.png',
  'icones/icone.svg',
  'js/affinage.js',
  'js/app.js',
  'js/archive.js',
  'js/base.js',
  'js/calc/bords.js',
  'js/calc/calage.js',
  'js/calc/cornerdetect.js',
  'js/calc/georef.js',
  'js/calc/gpx.js',
  'js/calc/homography.js',
  'js/calc/linalg.js',
  'js/calc/mvt.js',
  'js/calc/paquet.js',
  'js/calc/recale.js',
  'js/calc/trace.js',
  'js/calc/trait.js',
  'js/capteurs.js',
  'js/carte.js',
  'js/cartes.worker.js',
  'js/chemin.js',
  'js/drive.js',
  'js/ecrans/creation.js',
  'js/ecrans/decouvrir.js',
  'js/ecrans/dessin.js',
  'js/ecrans/liste.js',
  'js/ecrans/reglages.js',
  'js/ecrans/suivre.js',
  'js/horsligne.js',
  'js/ia.js',
  'js/images.js',
  'js/langues.js',
  'js/pays.json',
  'js/pdf.js',
  'js/plans.js',
  'js/pois.js',
  'js/recale.worker.js',
  'js/redresse.worker.js',
  'js/services.js',
  'js/textes/de.js',
  'js/textes/en.js',
  'js/textes/nl.js',
  'js/ui.js',
  'js/visionneuse.js',
  'lib/brotli.js',
  'lib/fflate.js',
  'lib/maplibre-gl.css',
  'lib/maplibre-gl.js',
  'manifest.webmanifest',
  'polices/icones.woff2',
  'polices/plus-jakarta-sans.woff2',
  'style.css',
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' }))))));
/* on ne touche qu'aux anciennes versions de l'app : les cartes gardées restent */
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('app-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'active') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), base = new URL('./', self.location).pathname; if (u.origin !== self.location.origin || !u.pathname.startsWith(base)) return;
  if (e.request.method === 'POST' && u.pathname === base + 'partage') { e.respondWith((async () => { const f = (await e.request.formData()).get('fichier'); if (f) await (await caches.open('recu')).put('fichier', new Response(f, { headers: { 'x-nom': encodeURIComponent(f.name || '') } })); return Response.redirect('./?recu=1', 303); })()); return; }
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => { const c = await caches.open(VERSION), r = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }); return r || fetch(e.request); })());
});
