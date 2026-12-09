/* CloudDesk / Windows 11 Web OS — service worker
   Offline shell: cache-first for the app UI, network-first for Firebase/Google
   traffic is left untouched (never cache cross-origin API calls). */
const CACHE = 'webos-shell-v1';
const SHELL = [
  '/CloudDesk.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;                 // uploads/posts go to network
  if (url.origin !== location.origin) return;             // Firebase / Google APIs: bypass
  if (url.pathname.startsWith('/__/')) return;            // Firebase internals

  // app shell + same-origin assets: cache-first with background refresh
  e.respondWith(
    caches.match(e.request).then(hit => {
      const fetching = fetch(e.request).then(resp => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return resp;
      }).catch(() => hit);
      return hit || fetching;
    })
  );
});
