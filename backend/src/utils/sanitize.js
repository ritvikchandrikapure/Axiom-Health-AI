const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Strip NoSQL-operator keys ($…), dotted keys and prototype-pollution keys from untrusted input. */
export function sanitizeInput(value, depth = 0) {
  if (depth > 12) return undefined;
  if (Array.isArray(value)) return value.map((v) => sanitizeInput(v, depth + 1));
  if (value && typeof value === 'object') {
    if (value instanceof Date || Buffer.isBuffer(value)) return value;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.') || FORBIDDEN_KEYS.has(k)) continue;
      out[k] = sanitizeInput(v, depth + 1);
    }
    return out;
  }
  return value;
}
