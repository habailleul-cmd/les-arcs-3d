// Fichier généré par scripts/build_sw.py : ne pas modifier.
const V = 'f527544405fe', APP = 'arcs3d-app-' + V, TILES = 'arcs3d-vues', FILES = ["./", "data/graphe.json", "data/infos.json", "data/pistes.geojson", "data/remontees.geojson", "icon-180.png", "icon-192.png", "icon-512.png", "js/flight.js", "js/gpx.js", "js/journee.js", "js/main.js", "js/map.js", "js/meteo.js", "js/offline.js", "js/restos-data.js", "js/restos.js", "js/route.js", "js/router.js", "js/snow-worker.js", "js/soleil.js", "js/sun-worker.js", "js/util.js", "js/webcams.js", "manifest.webmanifest", "style.css", "vendor/fonts/bold/0-255.pbf", "vendor/fonts/bold/256-511.pbf", "vendor/fonts/bold/8192-8447.pbf", "vendor/maplibre-gl.css", "vendor/maplibre-gl.js", "version.json"];
const HOSTS = ['data.geopf.fr', 's3.amazonaws.com'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => Promise.all(FILES.map(async f => { // ?v= : jamais une ancienne copie gardée 10 min par GitHub
  const r = await fetch(f + '?v=' + V, { cache: 'reload' }); if (!r.ok) throw Error(f + ' ' + r.status); await c.put(f, r);
}))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('arcs3d-app-') && n !== APP).map(n => caches.delete(n)))).then(() => self.clients.claim())));
let puts = 0;
async function tile(req) {
  const hit = await caches.match(req.url, { ignoreVary: true }); if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) { const c = await caches.open(TILES), copy = r.clone(); c.put(req.url, copy).catch(() => {}); if (++puts % 200 === 0) c.keys().then(k => k.length > 2500 && k.slice(0, 600).forEach(q => c.delete(q))); }
  return r;
}
async function file(req) {
  const c = await caches.open(APP), hit = await c.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
  return hit || fetch(req);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (HOSTS.includes(u.hostname)) e.respondWith(tile(e.request));
  else if (u.href.startsWith(self.registration.scope)) e.respondWith(file(e.request));
});
