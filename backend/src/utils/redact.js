const SENSITIVE = /pass(word)?|token|secret|authorization|cookie|otp|^code$|backup|cvv|card(number)?|^pin$|ssn|hash/i;

/** Deep-copy `value` replacing the value of any sensitive-looking key. Safe for cycles. */
export function redact(value, seen = new WeakSet(), depth = 0) {
  if (depth > 8) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.map((v) => redact(v, seen, depth + 1));
  if (value && typeof value === 'object') {
    if (value instanceof Date) return value;
    if (seen.has(value)) return '[CIRCULAR]';
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? '[REDACTED]' : redact(v, seen, depth + 1);
    return out;
  }
  return value;
}
