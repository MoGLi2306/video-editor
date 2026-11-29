// Offline support (filled in at build time by vite.config.ts). Only this site's own files are handled;
// requests to Gemini or Hugging Face go straight to the network.
const VERSION = '__VERSION__';
const CACHE = `app-${VERSION}`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // pages: try the network (to get updates), fall back to the stored copy when offline
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return r; })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? caches.match('./')));
    return;
  }
  // files with a content hash never change: stored copy first, otherwise fetch and keep it
  e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  })));
});
