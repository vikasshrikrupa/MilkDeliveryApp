const CACHE_NAME = 'sangam-milk-v2';
const APP_SHELL = [
  './',
  './index.html',
  './customer.html',
  './agent.html',
  './admin.html',
  './css/styles.css',
  './js/config.js',
  './js/api.js',
  './js/auth.js',
  './js/customer.js',
  './js/agent.js',
  './js/admin.js',
  './manifest.json',
  './assets/icon.svg',
  './assets/products/cow-milk.png',
  './assets/products/buffalo-milk.png',
  './assets/products/curd.png',
  './assets/products/paneer.png',
  './assets/products/cow-ghee.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Never cache Apps Script API requests
  if (request.url.includes('script.google.com')) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
