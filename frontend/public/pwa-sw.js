import { CACHE_NAME, CACHE_PREFIX, PUBLIC_ASSETS, classifyRequest, validPublicResponse } from './pwa/policy.js';
const origin = self.location.origin;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Fetch all before writing; a missing/misconfigured asset prevents activation.
    const entries = await Promise.all(PUBLIC_ASSETS.map(async path => {
      const url = new URL(path, origin).href;
      const response = await fetch(url, { credentials: 'omit', cache: 'reload', redirect: 'error' });
      if (!validPublicResponse(response, path)) throw new Error('Public PWA asset unavailable');
      return [url, response];
    }));
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(entries.map(([url, response]) => cache.put(url, response)));
    // Updates wait until old tabs close or the user explicitly accepts them.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'AXIOM_ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const mode = classifyRequest(event.request, origin);
  if (mode === 'pass') return;
  event.respondWith((async () => {
    if (mode === 'public') {
      const cached = await caches.match(event.request.url, { cacheName: CACHE_NAME });
      return cached || fetch(event.request, { credentials: 'omit' });
    }
    // No writes, no cached dashboard, no cached API data. HTTP errors stay HTTP errors.
    try { return await fetch(event.request); }
    catch {
      return await caches.match(new URL('/pwa/offline.html', origin).href, { cacheName: CACHE_NAME })
        || new Response('Offline. For emergencies in India, call 112 using your phone.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  })());
});
