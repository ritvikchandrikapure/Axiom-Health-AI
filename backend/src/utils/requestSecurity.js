import { badRequest } from './httpErrors.js';

const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const invalidKey = key => !key || key.startsWith('$') || /[.\[\]\u0000-\u001f\u007f]/u.test(key) || forbidden.has(key);
const rejected = () => badRequest('Request contains unsupported fields or structure.', undefined, 'UNSAFE_INPUT');

/** Reject, never silently remove, unsafe keys in parsed JSON. Bound traversal work. */
export function assertSafeJson(value, { maxDepth = 12, maxNodes = 20000 } = {}) {
  const queue = [[value, 0]];
  let nodes = 0;
  while (queue.length) {
    const [current, depth] = queue.pop();
    if (++nodes > maxNodes || depth > maxDepth) throw rejected();
    if (!current || typeof current !== 'object') continue;
    const array = Array.isArray(current);
    if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(current))) throw rejected();
    for (const [key, child] of Object.entries(current)) {
      if (!array && invalidKey(key)) throw rejected();
      if (queue.length + nodes >= maxNodes) throw rejected();
      queue.push([child, depth + 1]);
    }
  }
}

/** All existing API query parameters are scalar. Inspect raw keys before trusting parser output. */
export function assertSafeQuery(originalUrl = '') {
  const pos = originalUrl.indexOf('?');
  if (pos === -1) return;
  const raw = originalUrl.slice(pos + 1);
  if (raw.length > 16384) throw rejected();
  const seen = new Set();
  for (const [key] of new URLSearchParams(raw)) {
    if (invalidKey(key) || seen.has(key) || seen.size >= 100) throw rejected();
    seen.add(key);
  }
}
