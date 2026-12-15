/* AI Contacts service worker: offline app shell, never caches API responses. */
const VERSION = 'ai-contacts-v2';
const CACHE = `${VERSION}-static`;
const SHELL_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.allSettled(SHELL_URLS.map((url) => cache.add(url)));
      // Pre-cache the hashed JS/CSS referenced by index.html so offline works after the first visit.
      try {
        const res = await fetch('/', { cache: 'no-cache' });
        if (res.ok && new URL(res.url).origin === self.location.origin) {
          const html = await res.clone().text();
          await cache.put('/', res);
          const assets = new Set();
          const re = /(?:src|href)="(\/assets\/[^"]+)"/g;
          let m;
          while ((m = re.exec(html))) assets.add(m[1]);
          await Promise.allSettled([...assets].map((url) => cache.add(url)));
        }
      } catch {
        /* offline during install: runtime caching will fill in later */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch Google photos, fonts, etc.
  if (url.pathname.startsWith('/api/')) return; // API is always live â€” never cache private data.

  // App navigations: network first, fall back to the cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          // Only cache our own app shell â€” never an Access login page after cookie expiry.
          if (fresh && fresh.ok && new URL(fresh.url).origin === self.location.origin) {
            const cache = await caches.open(CACHE);
            await cache.put('/', fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cache = await caches.open(CACHE);
          return (await cache.match('/')) || Response.error();
        }
      })(),
    );
    return;
  }

  // Static assets: cache first, refresh in the background.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const isStatic = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/favicon.svg';
      if (cached) {
        fetch(req)
          .then((res) => {
            if (res && res.ok && new URL(res.url).origin === self.location.origin) return cache.put(req, res.clone());
          })
          .catch(() => {});
        return cached;
      }
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok && isStatic && new URL(fresh.url).origin === self.location.origin) {
          cache.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch {
        return Response.error();
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
