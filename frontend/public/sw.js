/* global self, caches, fetch, URL, Response */
const CACHE_NAME = 'seismo-offline-v5';
const CORE_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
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

function offlineResponse() {
  return new Response('Offline', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

async function matchShellFallback(request) {
  const exact = await caches.match(request, { ignoreSearch: true });
  if (exact instanceof Response) return exact;

  const indexHtml = await caches.match('/index.html', { ignoreSearch: true });
  if (indexHtml instanceof Response) return indexHtml;

  const root = await caches.match('/', { ignoreSearch: true });
  if (root instanceof Response) return root;

  return offlineResponse();
}

async function handleNavigationRequest(request) {
  try {
    const res = await fetch(request);
    if (res instanceof Response) {
      if (res.ok) {
        const cloneForRoot = res.clone();
        const cloneForIndex = res.clone();
        caches
          .open(CACHE_NAME)
          .then((c) =>
            Promise.all([c.put('/', cloneForRoot), c.put('/index.html', cloneForIndex)])
          )
          .catch(() => undefined);
      }
      return res;
    }
  } catch {
    // Fall through to cached shell or 503 offline fallback
  }

  try {
    return await matchShellFallback(request);
  } catch {
    return offlineResponse();
  }
}

async function handleAssetRequest(request) {
  try {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached instanceof Response) {
      return cached;
    }
  } catch {
    // Continue to network fetch
  }

  try {
    const res = await fetch(request);
    if (res instanceof Response) {
      if (res.ok) {
        const clone = res.clone();
        caches
          .open(CACHE_NAME)
          .then((c) => c.put(request, clone))
          .catch(() => undefined);
      }
      return res;
    }
  } catch {
    // Fall through to cached fallback or 503 offline response
  }

  try {
    const cachedFallback = await caches.match(request, { ignoreSearch: true });
    if (cachedFallback instanceof Response) {
      return cachedFallback;
    }
  } catch {
    // Fall through to 503 offline response
  }

  return offlineResponse();
}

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
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  event.respondWith(handleAssetRequest(request));
});
