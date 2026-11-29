/* =========================================================
   sw.js — Service worker: guarda la app en el iPhone para
   que abra al instante y funcione sin conexión.

   Estrategia "rápido y luego actualizo": sirve la copia
   guardada y, en segundo plano, descarga la versión nueva
   para la próxima vez que abras la app.

   👉 Cuando subas cambios, sube también el número de VERSION
      para forzar que se renueve toda la caché.
   ========================================================= */

const VERSION = 'v1.0.0';
const CACHE = `mi-agenda-${VERSION}`;

// Archivos que forman la app (rutas relativas: funciona en cualquier carpeta)
const FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/components.css',
  './vendor/chart.umd.min.js',
  './js/app.js',
  './js/db.js',
  './js/utils.js',
  './js/ui.js',
  './js/pin.js',
  './js/backup.js',
  './js/ics.js',
  './js/seed.js',
  './js/data/finanzas.js',
  './js/data/habitos.js',
  './js/data/calendario.js',
  './js/views/hoy.js',
  './js/views/finanzas.js',
  './js/views/calendario.js',
  './js/views/habitos.js',
  './js/views/ajustes.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// Instalación: descarga y guarda todos los archivos
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

// Activación: borra las cachés de versiones anteriores
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mi-agenda-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Peticiones: primero la caché; mientras, se actualiza en segundo plano
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Para la página principal ignoramos parámetros (?source=pwa, etc.)
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });

    const network = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const res = await network;
    if (res) return res;
    // Sin conexión y sin copia: si es una navegación, devolvemos la app
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('Sin conexión', { status: 503, statusText: 'Offline' });
  })());
});
