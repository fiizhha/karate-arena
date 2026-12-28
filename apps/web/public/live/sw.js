/*
 * Tatami Arena Live service worker (scope: /live/).
 * Separate from the admin service worker: it only caches the public live app
 * shell, manifest, icons, and shared static assets. API calls, WebSockets,
 * non-GET requests, and everything outside /live/ stay out of this cache.
 * Live navigations are network-first with the cached /live/ shell fallback.
 */
const CACHE_NAME = 'tatami-live-v0.2.1';
const APP_SHELL = [
  '/live/',
  '/live/manifest.webmanifest',
  '/live/icon-192x192.png',
  '/live/icon-512x512.png',
];
const STATIC_PATH = /^\/(assets\/.+|live\/(manifest\.webmanifest|icon-\d+x\d+\.png))$/;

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
            .filter((key) => key.startsWith('tatami-live-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheable(response) {
  return response && response.ok && response.type === 'basic';
}

async function networkFirst(request, shellUrl) {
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
    const shell = await cache.match(shellUrl);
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
  // API, auth, realtime sockets and service workers stay network-only.
  if (
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/socket.io') ||
    url.pathname === '/live/sw.js' ||
    url.pathname === '/sw.js'
  ) {
    return;
  }
  if (request.mode === 'navigate') {
    if (url.pathname === '/live' || url.pathname === '/live/' || url.pathname.startsWith('/live/')) {
      event.respondWith(networkFirst(request, '/live/'));
    }
    return;
  }
  if (STATIC_PATH.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
