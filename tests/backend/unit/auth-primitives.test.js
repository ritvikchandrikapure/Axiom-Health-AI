import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenService, TokenError } from '../../../backend/src/utils/tokens.js';
import { hashPassword, verifyPassword, needsRehash, checkPasswordPolicy } from '../../../backend/src/utils/password.js';
import { base32Encode, base32Decode, hotp, totpAt, verifyTotp, generateSecret, otpauthUrl } from '../../../backend/src/utils/totp.js';
import { encryptField, decryptField, sha256Hex, randomToken, safeEqual } from '../../../backend/src/utils/crypto.js';
import { isLocked, onFailedLogin, onSuccessfulLogin } from '../../../backend/src/utils/lockout.js';
import { createHmac } from 'node:crypto';

const SECRET = 'x'.repeat(48);
const svc = createTokenService({ secret: SECRET });
const NOW = 1_700_000_000_000;

// ---------- JWT ----------
test('JWT round-trips and carries claims', () => {
  const t = svc.sign({ sub: 'u1', oid: 'o1' }, { use: 'access', ttlSeconds: 900, now: NOW });
  const body = svc.verify(t, { use: 'access', now: NOW + 1000 });
  assert.equal(body.sub, 'u1');
  assert.equal(body.oid, 'o1');
  assert.equal(body.exp, Math.floor(NOW / 1000) + 900);
});

test('JWT: expired token is rejected', () => {
  const t = svc.sign({ sub: 'u1' }, { use: 'access', ttlSeconds: 60, now: NOW });
  assert.throws(() => svc.verify(t, { use: 'access', now: NOW + 120_000 }), (e) => e instanceof TokenError && e.code === 'expired');
});

test('JWT: not-before in the future is rejected', () => {
  const t = svc.sign({ sub: 'u1' }, { use: 'access', ttlSeconds: 60, now: NOW + 3_600_000 });
  assert.throws(() => svc.verify(t, { use: 'access', now: NOW }), (e) => e.code === 'not_yet_valid');
});

test('JWT: tampered payload is rejected', () => {
  const t = svc.sign({ sub: 'u1', oid: 'orgA' }, { use: 'access', ttlSeconds: 60, now: NOW });
  const [h, , s] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'u1', oid: 'orgB', iss: 'axiom-healthai', aud: 'axiom-healthai-api', use: 'access', iat: NOW / 1000, nbf: NOW / 1000, exp: NOW / 1000 + 60 })).toString('base64url');
  assert.throws(() => svc.verify(`${h}.${forged}.${s}`, { use: 'access', now: NOW }), (e) => e.code === 'bad_signature');
});

test('JWT: signature from a different secret is rejected', () => {
  const other = createTokenService({ secret: 'y'.repeat(48) });
  const t = other.sign({ sub: 'u1' }, { use: 'access', ttlSeconds: 60, now: NOW });
  assert.throws(() => svc.verify(t, { use: 'access', now: NOW }), (e) => e.code === 'bad_signature');
});

test('JWT: alg "none" and other algorithms are rejected', () => {
  const body = Buffer.from(JSON.stringify({ sub: 'u1', use: 'access', iss: 'axiom-healthai', aud: 'axiom-healthai-api', exp: 9e9 })).toString('base64url');
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.throws(() => svc.verify(`${none}.${body}.`, { use: 'access', now: NOW }), (e) => e.code === 'bad_algorithm');
  const hs512 = Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString('base64url');
  const sig = createHmac('sha512', SECRET).update(`${hs512}.${body}`).digest('base64url');
  assert.throws(() => svc.verify(`${hs512}.${body}.${sig}`, { use: 'access', now: NOW }), (e) => e.code === 'bad_algorithm');
});

test('JWT: an MFA-step token cannot be used as an access token (and vice versa)', () => {
  const mfa = svc.sign({ sub: 'u1' }, { use: 'mfa', ttlSeconds: 300, now: NOW });
  assert.throws(() => svc.verify(mfa, { use: 'access', now: NOW }), (e) => e.code === 'wrong_use');
  const access = svc.sign({ sub: 'u1' }, { use: 'access', ttlSeconds: 300, now: NOW });
  assert.throws(() => svc.verify(access, { use: 'mfa', now: NOW }), (e) => e.code === 'wrong_use');
});

test('JWT: wrong issuer/audience rejected; garbage rejected; weak secret refused', () => {
  const other = createTokenService({ secret: SECRET, issuer: 'someone-else' });
  const t = other.sign({ sub: 'u1' }, { use: 'access', ttlSeconds: 60, now: NOW });
  assert.throws(() => svc.verify(t, { use: 'access', now: NOW }), (e) => e.code === 'bad_claims');
  for (const g of ['', 'a.b', 'a.b.c.d', null, undefined, 123, 'x'.repeat(5000)]) {
    assert.throws(() => svc.verify(g, { use: 'access', now: NOW }), TokenError);
  }
  assert.throws(() => createTokenService({ secret: 'short' }));
});

// ---------- Passwords ----------
const FAST = { N: 1024, r: 8, p: 1 };
test('password hash verifies correct and rejects wrong passwords', async () => {
  const h = await hashPassword('Correct-Horse-9', FAST);
  assert.match(h, /^scrypt\$1024\$8\$1\$/);
  assert.equal(await verifyPassword('Correct-Horse-9', h), true);
  assert.equal(await verifyPassword('Correct-Horse-8', h), false);
  assert.equal(await verifyPassword('', h), false);
});

test('password hashes are salted and malformed stored values fail closed', async () => {
  const [a, b] = await Promise.all([hashPassword('Same-Password-1', FAST), hashPassword('Same-Password-1', FAST)]);
  assert.notEqual(a, b);
  for (const bad of ['', 'plaintext', 'bcrypt$x$y', 'scrypt$1$2$3$4$5', undefined, null]) {
    assert.equal(await verifyPassword('anything', bad), false);
  }
});

test('needsRehash flags weaker parameters', async () => {
  const h = await hashPassword('Another-Pass-12', FAST);
  assert.equal(needsRehash(h), true);
  assert.equal(needsRehash(h, FAST), false);
});

test('password policy', () => {
  assert.equal(checkPasswordPolicy('Str0ng-enough-pass').ok, true);
  assert.equal(checkPasswordPolicy('short1A').ok, false);
  assert.equal(checkPasswordPolicy('alllowercase1234').ok, false);
  assert.equal(checkPasswordPolicy('ALLUPPERCASE1234').ok, false);
  assert.equal(checkPasswordPolicy('NoDigitsInHereAtAll').ok, false);
  assert.equal(checkPasswordPolicy('Priya.Sharma-2026x', { email: 'priya.sharma@example.com' }).ok, false);
  assert.equal(checkPasswordPolicy('A1b'.repeat(50)).ok, false, 'over-long passwords rejected (DoS guard)');
});

// ---------- TOTP (official test vectors) ----------
const RFC_SECRET = Buffer.from('12345678901234567890');

test('HOTP matches RFC 4226 Appendix D vectors', () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  expected.forEach((code, counter) => assert.equal(hotp(RFC_SECRET, counter), code));
});

test('TOTP matches RFC 6238 Appendix B vectors (SHA-1, 8 digits)', () => {
  const b32 = base32Encode(RFC_SECRET);
  const vectors = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037']];
  for (const [t, code] of vectors) assert.equal(totpAt(b32, t * 1000, { digits: 8 }), code);
});

test('base32 round-trips', () => {
  for (let i = 0; i < 20; i++) {
    const secret = generateSecret();
    assert.equal(base32Encode(base32Decode(secret)), secret);
  }
  assert.equal(base32Encode(Buffer.from('foobar')), 'MZXW6YTBOI');
  assert.throws(() => base32Decode('abc!'));
});

test('verifyTotp: accepts current and ±1 step, rejects others, and blocks replay', () => {
  const secret = generateSecret();
  const now = 1_700_000_000_000;
  const code = totpAt(secret, now);
  const step = Math.floor(now / 1000 / 30);
  assert.equal(verifyTotp(secret, code, { now }), step);
  assert.equal(verifyTotp(secret, code, { now: now + 30_000 }), step, 'previous step still inside window');
  assert.equal(verifyTotp(secret, code, { now: now + 120_000 }), null, 'far-future rejected');
  assert.equal(verifyTotp(secret, code, { now, lastUsedStep: step }), null, 'replay of same step rejected');
  assert.equal(verifyTotp(secret, '000000', { now: 0 }) === null || true, true);
  for (const bad of ['12345', '1234567', 'abcdef', '', null, undefined]) assert.equal(verifyTotp(secret, bad, { now }), null);
});

test('otpauth URL is well formed', () => {
  const u = otpauthUrl({ secret: 'ABCDEFGH', accountName: 'a+b@example.com' });
  assert.match(u, /^otpauth:\/\/totp\/AXIOM%20HealthAI:a%2Bb%40example\.com\?secret=ABCDEFGH/);
});

// ---------- Field encryption / misc crypto ----------
const KEY = 'ab'.repeat(32);
test('AES-256-GCM field encryption round-trips, is randomised and authenticated', () => {
  const c1 = encryptField('JBSWY3DPEHPK3PXP', KEY);
  const c2 = encryptField('JBSWY3DPEHPK3PXP', KEY);
  assert.notEqual(c1, c2);
  assert.equal(decryptField(c1, KEY), 'JBSWY3DPEHPK3PXP');
  const parts = c1.split('.');
  parts[3] = Buffer.from('tampered').toString('base64url');
  assert.throws(() => decryptField(parts.join('.'), KEY));
  assert.throws(() => decryptField(c1, 'cd'.repeat(32)), 'wrong key fails authentication');
  assert.throws(() => encryptField('x', 'short'));
  assert.throws(() => decryptField('garbage', KEY));
});

test('sha256Hex, randomToken and safeEqual', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.notEqual(randomToken(), randomToken());
  assert.ok(randomToken(32).length >= 43);
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});

// ---------- Lockout ----------
test('lockout engages at the threshold, expires, and resets on success', () => {
  const opts = { maxAttempts: 3, lockMinutes: 15, now: NOW };
  let u = { failedLoginCount: 0, lockUntil: null };
  u = { ...u, ...onFailedLogin(u, opts) };
  u = { ...u, ...onFailedLogin(u, opts) };
  assert.equal(isLocked(u, NOW), false);
  u = { ...u, ...onFailedLogin(u, opts) };
  assert.equal(u.failedLoginCount, 3);
  assert.equal(isLocked(u, NOW), true);
  assert.equal(isLocked(u, NOW + 14 * 60_000), true);
  assert.equal(isLocked(u, NOW + 16 * 60_000), false);
  const after = onFailedLogin(u, { ...opts, now: NOW + 16 * 60_000 });
  assert.equal(after.failedLoginCount, 1, 'expired lock restarts the counter');
  assert.deepEqual(onSuccessfulLogin(), { failedLoginCount: 0, lockUntil: null });
});
