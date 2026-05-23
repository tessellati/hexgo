const CACHE_NAME = 'hex-go-suite-cache-v1';

// Local files (can be fetched safely with standard CORS configurations)
const LOCAL_ASSETS = [
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// CDNs requiring CORS (React and ReactDOM have crossorigin in index.html, unpkg supports CORS)
const CORS_CDN_ASSETS = [
  'https://unpkg.com/react@18/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18/umd/react-dom.production.min.js'
];

// CDNs not requiring CORS (Tailwind does not support CORS fetch, script tag lacks crossorigin)
const OPAQUE_CDN_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://unpkg.com/@babel/standalone/babel.min.js'
];

// Force immediate activation & cache both local assets and CDN frameworks cleanly
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pre-caching application resources...');
      
      const localPromises = cache.addAll(LOCAL_ASSETS);

      // Fetch CORS-compliant CDN resources using default fetch behaviors
      const corsCdnPromises = Promise.all(
        CORS_CDN_ASSETS.map((url) => {
          return fetch(url, { mode: 'cors' })
            .then((response) => {
              if (response.ok) return cache.put(url, response);
              throw new Error(`CORS Fetch failed: ${url}`);
            })
            .catch((err) => console.warn('[Service Worker] Failed pre-caching CORS CDN:', url, err));
        })
      );

      // Fetch non-CORS Tailwind using no-cors to bypass CORS blockages and return an opaque response
      const opaqueCdnPromises = Promise.all(
        OPAQUE_CDN_ASSETS.map((url) => {
          return fetch(url, { mode: 'no-cors' })
            .then((response) => cache.put(url, response))
            .catch((err) => console.warn('[Service Worker] Failed pre-caching Opaque CDN:', url, err));
        })
      );

      return Promise.all([localPromises, corsCdnPromises, opaqueCdnPromises]);
    }).then(() => self.skipWaiting())
  );
});

// Purge any stale cache profiles
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[Service Worker] Clearing old cache:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Stale-While-Revalidate network and cache gateway
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          // Allow both standard 200 responses and Opaque responses (status 0) to be cached on fetch
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          return cachedResponse; // Fallback to cache if completely offline
        });

      return cachedResponse || fetchPromise;
    })
  );
});