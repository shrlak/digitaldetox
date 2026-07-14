// Minimal offline app-shell cache. Bump CACHE_NAME on any asset change so
// clients pick up the new version instead of serving stale files forever.
const CACHE_NAME = 'key-app-shell-v1';
const SCOPE = self.registration.scope;
const APP_SHELL = [
  '',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/storage.js',
  'js/state.js',
  'js/timer.js',
  'js/stats.js',
  'js/nfc.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
].map((path) => new URL(path, SCOPE).toString());

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).catch(() => caches.match(new URL('index.html', SCOPE).toString()));
    })
  );
});
