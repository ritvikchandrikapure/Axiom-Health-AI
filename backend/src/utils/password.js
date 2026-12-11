import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const DEFAULTS = Object.freeze({ N: 65536, r: 8, p: 1, keyLen: 64 });
const MAXMEM = 256 * 1024 * 1024;

/** Stored format: scrypt$N$r$p$<salt b64>$<hash b64>. Parameters travel with the hash so they can be raised later. */
export async function hashPassword(password, params = {}) {
  const { N, r, p, keyLen } = { ...DEFAULTS, ...params };
  const salt = randomBytes(16);
  const derived = await scrypt(password.normalize('NFKC'), salt, keyLen, { N, r, p, maxmem: MAXMEM });
  return ['scrypt', N, r, p, salt.toString('base64'), derived.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const derived = await scrypt(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, {
      N: Number(N), r: Number(r), p: Number(p), maxmem: MAXMEM,
    });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function needsRehash(stored, params = {}) {
  const { N, r, p } = { ...DEFAULTS, ...params };
  const [scheme, sN, sr, sp] = String(stored).split('$');
  return scheme !== 'scrypt' || Number(sN) < N || Number(sr) < r || Number(sp) < p;
}

let dummy;
/** Burn equivalent CPU time when the account does not exist, so response timing does not reveal valid emails. */
export async function dummyVerify(password) {
  dummy ??= await hashPassword('dummy-password-for-timing-equalisation');
  await verifyPassword(password, dummy);
  return false;
}

/** Policy: 12-128 chars, mixed case, a digit, and must not embed the email's local part. */
export function checkPasswordPolicy(password, { email = '' } = {}) {
  const problems = [];
  if (typeof password !== 'string' || password.length < 12) problems.push('Use at least 12 characters');
  if (password && password.length > 128) problems.push('Use at most 128 characters');
  if (!/[a-z]/.test(password || '')) problems.push('Add a lowercase letter');
  if (!/[A-Z]/.test(password || '')) problems.push('Add an uppercase letter');
  if (!/[0-9]/.test(password || '')) problems.push('Add a number');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && (password || '').toLowerCase().includes(local)) problems.push('Do not include your email name');
  return { ok: problems.length === 0, problems };
}
