import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeInput } from '../../../backend/src/utils/sanitize.js';
import { redact } from '../../../backend/src/utils/redact.js';
import { parsePagination, pageMeta, escapeRegex } from '../../../backend/src/utils/pagination.js';

test('sanitizeInput removes operator keys, dotted keys and prototype-pollution keys', () => {
  const dirty = JSON.parse('{"email":{"$ne":null},"a.b":1,"ok":"yes","nested":{"$gt":"","fine":2},"arr":[{"$where":"x","k":1}],"__proto__":{"admin":true},"constructor":{"x":1}}');
  const clean = sanitizeInput(dirty);
  assert.deepEqual(clean, { email: {}, ok: 'yes', nested: { fine: 2 }, arr: [{ k: 1 }] });
  assert.equal({}.admin, undefined, 'Object.prototype was not polluted');
});

test('sanitizeInput leaves primitives, dates and clean data untouched', () => {
  const d = new Date();
  assert.equal(sanitizeInput('x'), 'x');
  assert.equal(sanitizeInput(5), 5);
  assert.equal(sanitizeInput(null), null);
  assert.equal(sanitizeInput({ d }).d, d);
});

test('redact hides credentials and tokens at any depth, including cycles', () => {
  const obj = { email: 'a@b.c', password: 'p', nested: { refreshToken: 't', accessToken: 'x', authorization: 'Bearer z', note: 'ok' }, list: [{ otp: '123456', code: '9' }], mfaBackupCodes: ['a'] };
  obj.self = obj;
  const r = redact(obj);
  assert.equal(r.password, '[REDACTED]');
  assert.equal(r.nested.refreshToken, '[REDACTED]');
  assert.equal(r.nested.accessToken, '[REDACTED]');
  assert.equal(r.nested.authorization, '[REDACTED]');
  assert.equal(r.list[0].otp, '[REDACTED]');
  assert.equal(r.list[0].code, '[REDACTED]');
  assert.equal(r.mfaBackupCodes, '[REDACTED]');
  assert.equal(r.nested.note, 'ok');
  assert.equal(r.email, 'a@b.c');
  assert.equal(r.self, '[CIRCULAR]');
});

test('pagination clamps hostile values', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 20, skip: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '10' }), { page: 3, limit: 10, skip: 20 });
  assert.deepEqual(parsePagination({ page: '-5', limit: '100000' }), { page: 1, limit: 100, skip: 0 });
  assert.deepEqual(parsePagination({ page: 'abc', limit: '0' }), { page: 1, limit: 20, skip: 0 });
  assert.deepEqual(pageMeta({ page: 2, limit: 10 }, 25), { page: 2, limit: 10, total: 25, totalPages: 3 });
  assert.equal(pageMeta({ page: 1, limit: 10 }, 0).totalPages, 1);
});

test('escapeRegex neutralises ReDoS / regex-injection input', () => {
  const evil = '(a+)+$.*[x]';
  const re = new RegExp(escapeRegex(evil));
  assert.ok(re.test(evil));
  assert.ok(!re.test('aaaa'));
});
