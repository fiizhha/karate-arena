/*
 * Tatami Arena Admin service worker (scope: /).
 * App-shell caching only: API calls, WebSockets, non-GET requests, and every
 * public live path (/live, /live/*) always go straight to the network. Live
 * pages have their own manifest, icons, and service worker under /live/.
 * Pages use network-first with the cached admin shell as the offline fallback.
 */
const CACHE_NAME = 'tatami-admin-v0.2.1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icon-192x192.png', '/icon-512x512.png'];
const STATIC_PATH = /^\/(assets\/|icon-\d+x\d+\.png$|manifest\.webmanifest$)/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('tatami-admin-') && key !== CACHE_NAME) ||
                key.startsWith('tatami-arena-'),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheable(response) {
  return response && response.ok && response.type === 'basic';
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    const shell = await cache.match('/');
    if (shell) return shell;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (isCacheable(response)) {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) return cached;
  const response = await network;
  if (response) return response;
  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The public live PWA is handled by /live/sw.js, never by the admin worker.
  if (url.pathname === '/live' || url.pathname.startsWith('/live/')) return;
  // API, auth, realtime sockets and service workers stay network-only.
  if (
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/socket.io') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }
  if (STATIC_PATH.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
