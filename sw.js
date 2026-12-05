// Service worker: gör appen körbar utan nät.
// Appfilerna cachas vid installation. Kartrutor cachas när de visas (max ~3000 st),
// så ett område du tittat på med täckning syns även utan täckning.
const VERSION = 'v2';
const APP = 'inspman-app-' + VERSION, TILES = 'inspman-tiles';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'drawing.js', 'photos.js', 'manifest.json',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const MAX_TILES = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('inspman-app-') && k !== APP).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    // Kartrutor: cache först, annars nät och spara
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); trimTiles(c); }
        return res;
      } catch { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (url.origin === self.location.origin) {
    // Appfiler: nät först (så uppdateringar slår igenom), cache om nät saknas
    e.respondWith(fetch(req).then(res => {
      if (res.ok) caches.open(APP).then(c => c.put(req, res.clone()));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
