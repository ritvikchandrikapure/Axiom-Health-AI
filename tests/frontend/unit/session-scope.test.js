import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionScope, sameSessionScope } from '../../../frontend/src/lib/sessionScope.js';
const token = (p = {}) => `h.${Buffer.from(JSON.stringify({ use: 'access', sub: 'u', sid: 's', oid: 'a', mid: 'm', ...p })).toString('base64url')}.sig`;
test('refresh token changes do not alter request scope when identity is unchanged', () => {
  assert.ok(sameSessionScope(sessionScope(token({ exp: 1 })), sessionScope(token({ exp: 2 }))));
});
test('different clinic, user, membership or session blocks retry', () => {
  for (const patch of [{ oid: 'b' }, { sub: 'v' }, { sid: 'z' }, { mid: 'n' }]) assert.equal(sameSessionScope(sessionScope(token()), sessionScope(token(patch))), false);
});
test('missing or invalid access tokens cannot match a valid scope', () => {
  for (const t of [null, 'garbage', token({ use: 'mfa' })]) assert.equal(sameSessionScope(sessionScope(t), sessionScope(token())), false);
});
