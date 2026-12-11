import { CACHE_NAME, PUBLIC_FILES, allowedPublicRequest } from './offline-policy.js';
const base = self.registration.scope;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Only fixed public resources. Do not send cookies or cache redirects/error pages.
    const entries = await Promise.all(PUBLIC_FILES.map(async file => {
      const url = new URL(file, base).href;
      const response = await fetch(url, { credentials:'omit', cache:'reload', redirect:'error' });
      const type = response.headers.get('content-type') || '';
      const expected = file.endsWith('.html') ? /text\/html/ : file.endsWith('.css') ? /text\/css/ : /javascript|ecmascript/;
      if (!response.ok || !expected.test(type)) throw new Error('Public guide asset unavailable');
      return [url,response];
    }));
    await Promise.all(entries.map(([url,response]) => cache.put(url,response)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('axiom-public-emergency-') && key !== CACHE_NAME) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (!allowedPublicRequest(event.request,base)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(event.request.url) || fetch(event.request);
  })());
});
