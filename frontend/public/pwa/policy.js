// Exact public, credential-free assets only. Never cache authenticated HTML, API responses or user input.
export const CACHE_PREFIX = 'axiom-pwa-public-';
export const CACHE_NAME = `${CACHE_PREFIX}v1`;
export const PUBLIC_ASSETS = Object.freeze([
  '/pwa/offline.html', '/pwa/offline.css',
  '/emergency-offline/index.html', '/emergency-offline/guide.css',
  '/emergency-offline/guide.js', '/emergency-offline/content.js', '/emergency-offline/offline-policy.js',
]);
export function classifyRequest(request, origin) {
  if (request.method !== 'GET') return 'pass';
  const url = new URL(request.url);
  if (url.origin !== origin) return 'pass';
  if (!url.search && !url.hash && PUBLIC_ASSETS.includes(url.pathname)) return 'public';
  // Only document navigations receive a static fallback. API and socket paths never do.
  if (/^\/(api|socket\.io)(\/|$)/i.test(url.pathname)) return 'pass';
  return request.mode === 'navigate' ? 'navigation' : 'pass';
}
export function validPublicResponse(response, path) {
  const type = response.headers.get('content-type') || '';
  const expected = path.endsWith('.html') ? /text\/html/i : path.endsWith('.css') ? /text\/css/i : /javascript|ecmascript/i;
  return response.ok && !response.redirected && expected.test(type);
}
