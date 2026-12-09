const SW_BUILD = '20261209-2030';
const CACHE_NAME = `jjc-shell-${SW_BUILD}`;
const APP_SHELL = [
  '/',
  `/styles.css?v=${SW_BUILD}`,
  '/vendor/supabase.min.js?v=2',
  '/icon-192.png?v=4',
  '/icon-512.png?v=4',
  '/apple-touch-icon.png?v=4'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('jjc-shell-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'REFRESH_SHELL') {
    event.waitUntil((async () => {
      try {
        const res = await fetch('/', { cache: 'no-store' });
        if (res && res.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('/', res.clone());
        }
      } catch {}
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage({ ok: true });
      }
    })());
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept manual PDFs or update check pings
  if (url.pathname.startsWith('/manuals/') || url.pathname === '/sw.js' || url.searchParams.has('_v')) {
    return;
  }

  // HTML navigation: Stale-While-Revalidate for instant iOS Home Screen launch
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match('/');
      const networkUpdate = fetch(new Request('/', { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) cache.put('/', res.clone());
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }
      const net = await networkUpdate;
      if (net) return net;
      return new Response('Offline. Please check your connection and try again.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
    return;
  }

  // Static app shell assets: Cache-First with network fallback
  if (
    url.pathname === '/styles.css' ||
    url.pathname.startsWith('/vendor/') ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        return new Response('', { status: 504 });
      }
    })());
  }
});
