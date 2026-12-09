const SW_BUILD = '20261209-2230';
const CACHE_NAME = `jjc-shell-${SW_BUILD}`;
const SCOPE_PATH = new URL('./', self.location.href).pathname;
const APP_SHELL = [
  SCOPE_PATH,
  `${SCOPE_PATH}styles.css?v=${SW_BUILD}`,
  `${SCOPE_PATH}vendor/supabase.min.js?v=2`,
  `${SCOPE_PATH}icon-192.png?v=4`,
  `${SCOPE_PATH}icon-512.png?v=4`,
  `${SCOPE_PATH}apple-touch-icon.png?v=4`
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
        const res = await fetch(SCOPE_PATH, { cache: 'no-store' });
        if (res && res.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(SCOPE_PATH, res.clone());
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
  if (!url.pathname.startsWith(SCOPE_PATH)) return;

  const relPath = url.pathname.slice(SCOPE_PATH.length);

  // Never intercept manual PDFs, sw.js itself, or update check pings
  if (relPath.startsWith('manuals/') || relPath === 'sw.js' || url.searchParams.has('_v')) {
    return;
  }

  // HTML navigation: Stale-While-Revalidate for instant iOS Home Screen launch
  if (req.mode === 'navigate' || relPath === '' || relPath === 'index.html') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(SCOPE_PATH);
      const networkUpdate = fetch(new Request(SCOPE_PATH, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) cache.put(SCOPE_PATH, res.clone());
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
    relPath === 'styles.css' ||
    relPath.startsWith('vendor/') ||
    relPath === 'icon-192.png' ||
    relPath === 'icon-512.png' ||
    relPath === 'apple-touch-icon.png' ||
    relPath === 'manifest.json'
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
