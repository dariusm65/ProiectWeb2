/* global self, caches, fetch, URL */
const CACHE_NAME = 'seismo-offline-v2';
const CORE_PRECACHE_URLS = [
  '/',
  '/ghid',
  '/harta',
  '/theme-init.js',
  '/fonts/bricolage-grotesque-700.woff2',
  '/fonts/plus-jakarta-sans-400.woff2',
  '/fonts/plus-jakarta-sans-400-ext.woff2',
  '/fonts/plus-jakarta-sans-500.woff2',
  '/fonts/plus-jakarta-sans-500-ext.woff2',
  '/fonts/plus-jakarta-sans-600.woff2',
  '/fonts/plus-jakarta-sans-600-ext.woff2',
  '/fonts/plus-jakarta-sans-700.woff2',
  '/fonts/plus-jakarta-sans-700-ext.woff2'
];

async function precacheShellAndAssets() {
  const cache = await caches.open(CACHE_NAME);
  const urls = new Set(CORE_PRECACHE_URLS);
  try {
    const res = await fetch('/', { cache: 'no-cache' });
    if (res.ok) {
      const html = await res.text();
      const matches = html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+\.(?:js|css))["']/g);
      for (const m of matches) {
        if (m[1]) urls.add(m[1]);
      }
    }
  } catch {
    // Ignore network failure during install; core routes still precache if reachable
  }
  await Promise.all(
    Array.from(urls).map((url) => cache.add(url).catch(() => undefined))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShellAndAssets());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          return (
            cached ||
            (await caches.match('/ghid', { ignoreSearch: true })) ||
            (await caches.match('/', { ignoreSearch: true }))
          );
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (cached) =>
        cached ||
        fetch(request)
          .then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, clone));
            }
            return res;
          })
          .catch(() => caches.match(request, { ignoreSearch: true }))
    )
  );
});
