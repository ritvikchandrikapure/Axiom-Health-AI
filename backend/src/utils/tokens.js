import { createHmac, timingSafeEqual } from 'node:crypto';

export class TokenError extends Error {
  constructor(code, message) { super(message); this.name = 'TokenError'; this.code = code; }
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const canonical = s => /^[A-Za-z0-9_-]+$/.test(s) && Buffer.from(s, 'base64url').toString('base64url') === s;
const HEADER = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

/**
 * Minimal HS256 JWT. Security properties (all covered by unit tests):
 *  - algorithm pinned to HS256 (alg "none" / RS256 confusion rejected)
 *  - constant-time signature comparison
 *  - exp / nbf / iat validated with small clock tolerance
 *  - issuer + audience + token "use" (access | mfa) must match
 */
export function createTokenService({ secret, issuer = 'axiom-healthai', audience = 'axiom-healthai-api', clockToleranceSeconds = 5 }) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('JWT secret must be at least 32 characters');
  const sign = (data) => createHmac('sha256', secret).update(data).digest();

  return {
    sign(payload, { use, ttlSeconds, now = Date.now() }) {
      if (!use || !Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) throw new Error('sign requires use and ttlSeconds');
      const iat = Math.floor(now / 1000);
      const body = { ...payload, iss: issuer, aud: audience, use, iat, nbf: iat, exp: iat + ttlSeconds };
      const input = `${HEADER}.${b64u(JSON.stringify(body))}`;
      return `${input}.${b64u(sign(input))}`;
    },
    verify(token, { use, now = Date.now() }) {
      if (typeof token !== 'string' || token.length > 4096) throw new TokenError('malformed', 'Malformed token');
      const parts = token.split('.');
      if (parts.length !== 3) throw new TokenError('malformed', 'Malformed token');
      const [h, p, s] = parts;
      if (!canonical(h) || !canonical(p)) throw new TokenError('malformed', 'Malformed token');
      let header;
      try { header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')); } catch { throw new TokenError('malformed', 'Malformed token'); }
      if (!plainObject(header)) throw new TokenError('malformed', 'Malformed token');
      if (header.alg !== 'HS256' || header.typ !== 'JWT') throw new TokenError('bad_algorithm', 'Unsupported algorithm');
      if (!canonical(s)) throw new TokenError('bad_signature', 'Invalid signature');
      const given = Buffer.from(s, 'base64url');
      const expected = sign(`${h}.${p}`);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new TokenError('bad_signature', 'Invalid signature');
      let body;
      try { body = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch { throw new TokenError('malformed', 'Malformed token'); }
      if (!plainObject(body)) throw new TokenError('malformed', 'Malformed token');
      const nowSec = Math.floor(now / 1000);
      if (body.iss !== issuer || body.aud !== audience) throw new TokenError('bad_claims', 'Wrong issuer or audience');
      if (body.use !== use) throw new TokenError('wrong_use', 'Token cannot be used here');
      if (![body.exp, body.nbf, body.iat].every(Number.isSafeInteger) || body.exp <= body.iat || body.nbf > body.exp) throw new TokenError('bad_claims', 'Invalid token times');
      if (nowSec >= body.exp + clockToleranceSeconds) throw new TokenError('expired', 'Token expired');
      if (nowSec + clockToleranceSeconds < body.nbf || nowSec + clockToleranceSeconds < body.iat) throw new TokenError('not_yet_valid', 'Token not yet valid');
      return body;
    },
  };
}
