/** Production configuration rules, kept independent of environment parsing. */
export function isHttpsOrigin(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.origin === value && !u.username && !u.password; } catch { return false; }
}
export function productionIssues(e) {
  if (e.NODE_ENV !== 'production') return [];
  const out = [];
  const issue = (path, message) => out.push({ path, message });
  if (!isHttpsOrigin(e.CLIENT_URL)) issue('CLIENT_URL', 'must be an HTTPS origin without a path or trailing slash');
  const origins = (e.CORS_ORIGINS || e.CLIENT_URL).split(',').map(s => s.trim());
  if (!origins.every(isHttpsOrigin)) issue('CORS_ORIGINS', 'must contain only explicit HTTPS origins');
  if (!origins.includes(e.CLIENT_URL)) issue('CORS_ORIGINS', 'must include CLIENT_URL');
  if (!e.ENABLE_TRANSACTIONS) issue('ENABLE_TRANSACTIONS', 'must be true in production; use a replica set');
  if (e.DEMO_PAYMENTS_ENABLED === 'true') issue('DEMO_PAYMENTS_ENABLED', 'demo payments are not allowed in production');
  if (e.BIND_HOST && !['127.0.0.1', '::1'].includes(e.BIND_HOST)) issue('BIND_HOST', 'bind to loopback for the supplied single-host deployment');
  if (!['false', '1', 'loopback'].includes(e.TRUST_PROXY)) issue('TRUST_PROXY', 'use false, loopback, or 1 behind exactly one trusted proxy');
  if (new Set(e.JWT_ACCESS_SECRET).size < 8) issue('JWT_ACCESS_SECRET', 'use a randomly generated secret');
  if (new Set(e.FIELD_ENCRYPTION_KEY.toLowerCase()).size < 4) issue('FIELD_ENCRYPTION_KEY', 'use a randomly generated encryption key');
  return out;
}
/** Only log stable event metadata in production, never arbitrary error messages or request paths. */
const SAFE_FIELDS = new Set(['requestId', 'method', 'status', 'ms', 'port', 'env', 'signal', 'unpaid', 'unanswered', 'failed', 'errorName']);
export function productionLogMeta(meta = {}) {
  return Object.fromEntries(Object.entries(meta).filter(([key, val]) => SAFE_FIELDS.has(key) && (typeof val === 'number' || (typeof val === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(val)))));
}
export function applyPrivateHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
}
