// Cobalt Ridge Ops service worker: installability + a public offline page. Nothing else.
// Security: this worker NEVER caches pages, API responses, sessions, credentials or other private data.
// It precaches only the static, public offline page and icons, and uses them when a page navigation
// fails because the device is offline. Every other request goes straight to the network untouched.
const CACHE = 'cro-public-v1';
const PUBLIC_ASSETS = ['/offline.html', '/offline.css', '/icons/icon-192.png', '/icons/favicon-32.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PUBLIC_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // forms, logout and API writes: never intercepted
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // API: never intercepted or cached

  // Page navigations: always the live network (no caching); offline page only when the network fails.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  // Assets used by the offline page itself: serve from the public precache, else the network.
  if (PUBLIC_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(req)));
  }
});
