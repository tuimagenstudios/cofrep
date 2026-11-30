// Service worker de Creador PDF: permite abrir la app sin internet.
// Siempre intenta la red primero (así llegan las actualizaciones) y, si no hay conexión, usa la última copia guardada.
// Solo se guardan archivos de esta carpeta; el paquete publicado está cifrado, así que la copia también.
const CACHE = 'creadorpdf-v1';
const CORE = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('creadorpdf-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL('./', location.href).pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Se pasa el pedido tal cual (sin opciones extra): las navegaciones no aceptan cambiarle el modo.
      const fresh = await fetch(req);
      if (fresh.ok && fresh.type === 'basic') cache.put(req, fresh.clone());
      return fresh;
    } catch {
      const hit = await cache.match(req, {ignoreSearch: true}) || (req.mode === 'navigate' ? await cache.match('./') : null);
      return hit || new Response('Sin conexión y sin copia guardada todavía.', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  })());
});
