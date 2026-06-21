// BAT7A DOMINO Service Worker
// Strategy: Cache-First with Network Fallback
// All app shell assets are pre-cached on install so the app
// works completely offline after the very first load.

const CACHE_VERSION = 'v1';
const CACHE_NAME = `bat7a-domino-${CACHE_VERSION}`;

// Every file the app needs to run completely offline
const APP_SHELL = [
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// ─── Install ────────────────────────────────────────────────────────────────
// Pre-cache all app shell assets so the app works on first offline visit.
// skipWaiting() means this SW activates without waiting for old tabs to close.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

// ─── Activate ───────────────────────────────────────────────────────────────
// Delete any old caches from previous versions.
// clients.claim() takes control of all open tabs immediately.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

// ─── Fetch ───────────────────────────────────────────────────────────────────
// Cache-first strategy:
//   1. Try to serve from cache (instant, works offline)
//   2. If not in cache, fetch from network and cache the response
//   3. If network fails too, return a minimal offline fallback for HTML requests
self.addEventListener('fetch', (event) => {
  // Only handle GET requests for same-origin or app shell resources
  if (event.request.method !== 'GET') return;

  // Skip chrome-extension and non-http(s) schemes
  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        // Serve from cache immediately; also refresh cache in background (stale-while-revalidate)
        const networkFetch = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return networkResponse;
          })
          .catch(() => {/* network unavailable — cache is already served */});

        return cached;
      }

      // Not in cache: try network, then cache the result
      return fetch(event.request)
        .then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200 || networkResponse.type === 'error') {
            return networkResponse;
          }
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return networkResponse;
        })
        .catch(() => {
          // Offline and not cached — return a minimal offline page for navigation requests
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 408, statusText: 'Offline' });
        });
    })
  );
});
