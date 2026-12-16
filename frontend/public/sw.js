/**
 * DurgaShakti Foils — Service Worker
 *
 * Strategy:
 *  - API calls (/api/*):  network-only (never cache live data)
 *  - Navigations (HTML):  network-first → cache fallback (SPA offline shell)
 *  - Static assets (JS/CSS/images/fonts): stale-while-revalidate
 */

const CACHE_NAME = 'dsf-v1';
const OFFLINE_URL = '/';

// Assets to pre-cache on install (app shell essentials)
const PRECACHE_URLS = ['/'];

// ── Install ──────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ── Fetch ─────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. Skip non-GET, cross-origin, and browser-extension requests
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // 2. API calls — always network, never cache
  if (url.pathname.startsWith('/api/')) return;

  // 3. HTML navigations — network-first, offline fallback to cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(OFFLINE_URL, clone));
          return response;
        })
        .catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // 4. Static assets — stale-while-revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const networkFetch = fetch(request).then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        });
        return cached || networkFetch;
      })
    )
  );
});
