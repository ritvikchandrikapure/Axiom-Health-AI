import { createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const generateSecret = (bytes = 20) => base32Encode(randomBytes(bytes));

/** RFC 4226 HOTP. */
export function hotp(secretBuf, counter, digits = 6, algorithm = 'sha1') {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac(algorithm, secretBuf).update(msg).digest();
  const offset = h[h.length - 1] & 0x0f;
  const bin = ((h[offset] & 0x7f) << 24) | (h[offset + 1] << 16) | (h[offset + 2] << 8) | h[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/** RFC 6238 TOTP. */
export const totpAt = (secretBase32, timeMs, { step = 30, digits = 6, algorithm = 'sha1' } = {}) =>
  hotp(base32Decode(secretBase32), Math.floor(timeMs / 1000 / step), digits, algorithm);

/**
 * Verify a code within ±window steps. Returns the matched step number or null.
 * Pass `lastUsedStep` to reject replays: a step <= lastUsedStep never verifies again.
 */
export function verifyTotp(secretBase32, code, { now = Date.now(), window = 1, step = 30, lastUsedStep = -1 } = {}) {
  if (!/^\d{6}$/.test(String(code))) return null;
  const secret = base32Decode(secretBase32);
  const current = Math.floor(now / 1000 / step);
  for (let w = -window; w <= window; w++) {
    const s = current + w;
    if (s <= lastUsedStep || s < 0) continue;
    if (hotp(secret, s) === String(code)) return s;
  }
  return null;
}

export const otpauthUrl = ({ secret, accountName, issuer = 'AXIOM HealthAI' }) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
