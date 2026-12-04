// Registers the service worker (public/sw.js). It only provides installability and a public offline page;
// it never caches pages, API responses or session data. Safe to load on every page.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* installability is optional; the app works without the worker */
    });
  });
}
export {};
