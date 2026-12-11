// Read-only deployment checks. No patient data, credentials, writes or emergency calls.
import { pathToFileURL } from 'node:url';
import { PUBLIC_ASSETS } from '../../frontend/public/pwa/policy.js';

export function validateOrigin(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.origin !== value || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) throw new Error('Use an HTTPS origin or local HTTP origin, with no path or credentials.');
  return url.origin;
}
export async function smoke(origin, fetcher = fetch) {
  const base = validateOrigin(origin);
  const results = [];
  const check = async (label, path, verify) => {
    try {
      const r = await fetcher(new URL(path, base), { method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!(await verify(r))) throw new Error('unexpected response');
      results.push({ label, pass: true });
    } catch { results.push({ label, pass: false }); }
  };
  const mime = (r, pattern) => pattern.test(r.headers.get('content-type') || '');
  const privateResponse = r => /(?:^|[,\s])no-store(?:$|[,\s])/i.test(r.headers.get('cache-control') || '') && r.headers.get('referrer-policy') === 'no-referrer';
  const jsonCheck = (status, predicate) => async r => r.status === status && privateResponse(r) && mime(r, /application\/json/i) && predicate(await r.json());
  await check('API liveness', '/api/v1/health', jsonCheck(200, j => j.status === 'ok' && j.service === 'axiom-healthai-api'));
  await check('MongoDB readiness', '/api/v1/health/ready', jsonCheck(200, j => j.status === 'ready' && j.database === 'connected'));
  await check('Anonymous private endpoint denied', '/api/v1/auth/me', jsonCheck(401, j => j.success === false));
  await check('Unknown API path stays JSON', '/api/v1/phase20-smoke-nonexistent', jsonCheck(404, j => j.error?.code === 'ROUTE_NOT_FOUND'));
  await check('Duplicate query rejected', '/api/v1/health?phase20=1&phase20=2', jsonCheck(400, j => j.error?.code === 'UNSAFE_INPUT'));
  await check('React production shell', '/', async r => r.ok && mime(r, /text\/html/i) && /id=["']root["']/.test(await r.text()));
  await check('Emergency route loads shell', '/emergency', async r => r.ok && mime(r, /text\/html/i) && /id=["']root["']/.test(await r.text()));
  await check('PWA manifest', '/manifest.webmanifest', async r => r.ok && mime(r, /(?:manifest\+json|application\/json)/i) && (await r.json()).name === 'AXIOM HealthAI');
  for (const path of ['/pwa-sw.js','/pwa/policy.js', ...PUBLIC_ASSETS]) {
    const type = path.endsWith('.html') ? /text\/html/i : path.endsWith('.css') ? /text\/css/i : /javascript|ecmascript/i;
    await check(`Public asset ${path}`, path, r => r.ok && mime(r, type));
  }
  if (base.startsWith('https:')) await check('HTTPS edge security headers', '/', r => r.ok && !!r.headers.get('strict-transport-security') && r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('x-frame-options') === 'DENY');
  return results;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const results = await smoke(process.argv[2]);
    for (const { label, pass } of results) console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
    console.log(`${results.filter(r => r.pass).length}/${results.length} checks passed. Not clinical or production approval.`);
    process.exitCode = results.every(r => r.pass) ? 0 : 1;
  } catch { console.error('Usage: node infrastructure/production/smoke.mjs https://clinic.example.com (or http://localhost:4173)'); process.exitCode = 1; }
}
