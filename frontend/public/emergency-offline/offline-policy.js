export const CACHE_NAME = 'axiom-public-emergency-v2';
export const PUBLIC_FILES = ['index.html','guide.css','guide.js','content.js','offline-policy.js'];
export function allowedPublicRequest(request, base) {
  return request.method === 'GET' && PUBLIC_FILES.some(file => new URL(file, base).href === request.url);
}
