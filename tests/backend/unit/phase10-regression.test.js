import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidId, scopeFilter, safeUpdate, stripProtected } from '../../../backend/src/utils/tenantScope.js';
import { socketClaims, sameSocketAuthority, requireOpenSocketRoom } from '../../../backend/src/realtime/accessRules.js';
const org = 'a'.repeat(24);
test('array ids are not concrete tenant identifiers', () => {
  assert.equal(isValidId([org]), false);
  assert.throws(() => scopeFilter([org]));
});
test('dotted protected fields cannot enter create or plain updates', () => {
  const input = { 'organizationId.x': org, '_id.x': org, firstName: 'Test' };
  assert.deepEqual(stripProtected(input), { firstName: 'Test' });
  assert.deepEqual(safeUpdate(input), { $set: { firstName: 'Test' } });
});
test('dotted tenant references and deeply nested tenant filters are rejected', () => {
  assert.throws(() => scopeFilter(org, { 'organizationId.x': org }));
  let filter = { organizationId: org };
  for (let i = 0; i < 12; i++) filter = { $and: [filter] };
  assert.throws(() => scopeFilter(org, filter));
});
const auth = { userId: 'u', sessionId: 's', organizationId: org, membershipId: 'm', roleKey: 'doctor', platformRole: 'none', permissions: new Set(['clinical:write']), user: { tokenVersion: 2 } };
test('socket claims carry only the original authenticated context', () => {
  assert.deepEqual(socketClaims(auth), { sub: 'u', sid: 's', oid: org, mid: 'm', ver: 2 });
});
test('socket permission or active organization changes invalidate authority', () => {
  assert.equal(sameSocketAuthority(auth, { ...auth, permissions: new Set(['clinical:write']) }), true);
  for (const patch of [{ organizationId: 'b' }, { roleKey: 'patient' }, { permissions: new Set() }, { permissions: new Set(['clinical:read']) }]) {
    assert.equal(sameSocketAuthority(auth, { ...auth, ...patch }), false);
  }
});
test('closed or cancelled consultation cannot relay active call events', () => {
  assert.throws(() => requireOpenSocketRoom({ state: { canJoin: false, blocked: 'CANCELLED', message: 'Cancelled' } }), { code: 'CANCELLED' });
  assert.throws(() => requireOpenSocketRoom({ state: { canJoin: true }, appointment: { mode: 'chat' } }, true), { code: 'NOT_A_VIDEO_CONSULTATION' });
  const open = { state: { canJoin: true }, appointment: { mode: 'video' } };
  assert.equal(requireOpenSocketRoom(open, true), open);
});
