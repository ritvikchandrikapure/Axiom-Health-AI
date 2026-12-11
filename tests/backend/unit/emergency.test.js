import test from 'node:test';
import assert from 'node:assert/strict';
import { newEmergencyId, emergencyCodePattern, canAdvanceIncident, validLocation, ID_TTL_DAYS, expiresInDays } from '../../../backend/src/utils/emergency.js';
import { hashToken, encryptField, decryptField } from '../../../backend/src/utils/crypto.js';
import { resolvePermissions } from '../../../backend/src/utils/rbac.js';
test('emergency QR is random, hashed and expires at 90 days', () => {
  const now = new Date('2026-12-07T00:00:00Z'); const a = newEmergencyId(now), b = newEmergencyId(now);
  assert.match(a.code,emergencyCodePattern); assert.notEqual(a.code,b.code); assert.notEqual(a.code,a.hash); assert.equal(a.hash,hashToken(a.code)); assert.equal(a.expiresAt.getTime(),expiresInDays(now,ID_TTL_DAYS).getTime());
});
test('incident lifecycle requires staff acknowledgement before closure, no backwards transitions', () => {
  assert.equal(canAdvanceIncident('recorded','acknowledged'),true); assert.equal(canAdvanceIncident('acknowledged','closed'),true);
  for (const [a,b] of [['recorded','closed'],['closed','acknowledged'],['acknowledged','recorded'],['recorded','recorded'],['recorded','dispatched']]) assert.equal(canAdvanceIncident(a,b),false);
});
test('location checks geographic bounds and finite numbers', () => {
  assert.equal(validLocation({latitude:21.1,longitude:79.1,accuracy:12}),true); assert.equal(validLocation({latitude:0,longitude:0,accuracy:0}),true);
  for (const x of [null,{latitude:91,longitude:0,accuracy:10},{latitude:0,longitude:181,accuracy:10},{latitude:NaN,longitude:0,accuracy:10},{latitude:0,longitude:0,accuracy:-1},{latitude:'0',longitude:0,accuracy:10}]) assert.equal(validLocation(x),false);
});
test('incident detail uses authenticated field encryption', () => {
  const key='ab'.repeat(32), msg=JSON.stringify({landmark:'Sample landmark',location:{latitude:1,longitude:2,accuracy:10}}), encrypted=encryptField(msg,key);
  assert.ok(!encrypted.includes('Sample landmark')); assert.equal(decryptField(encrypted,key),msg); assert.throws(()=>decryptField(encrypted,'cd'.repeat(32)));
});
test('review access is limited; clinical ID lookup is unavailable to administrative roles', () => {
  for(const roleKey of ['org_admin','doctor','clinic_owner_doctor','nurse']) assert.ok(resolvePermissions({roleKey}).has('emergency:review'));
  for(const roleKey of ['patient','receptionist','billing_staff','pharmacist','lab_technician']) assert.ok(!resolvePermissions({roleKey}).has('emergency:review'));
  assert.ok(!resolvePermissions({platformRole:'super_admin'}).has('emergency:review')); assert.ok(!resolvePermissions({roleKey:'org_admin'}).has('clinical:read'));
});
