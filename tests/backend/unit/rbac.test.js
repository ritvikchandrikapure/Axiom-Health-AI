import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_ROLES, isSystemRole, ORG_ROLE_KEYS } from '../../../backend/src/constants/roles.js';
import { ALL_PERMISSIONS, isKnownPermission, isClinicalPermission, isPlatformPermission, isGrantableToOrgRole } from '../../../backend/src/constants/permissions.js';
import { resolvePermissions, can, canAll, canAny, checkGrant, canAssignRole } from '../../../backend/src/utils/rbac.js';
import { portalFor } from '../../../backend/src/constants/portals.js';

const perms = (ctx) => resolvePermissions(ctx);

test('every permission referenced by a system role exists in the catalog', () => {
  for (const [key, role] of Object.entries(SYSTEM_ROLES)) {
    for (const p of role.permissions) assert.ok(isKnownPermission(p), `${key} references unknown permission ${p}`);
  }
});

test('permission catalog has no duplicates', () => {
  assert.equal(new Set(ALL_PERMISSIONS).size, ALL_PERMISSIONS.length);
});

test('Super Admin cannot read private clinical or patient data by default', () => {
  const p = perms({ platformRole: 'super_admin' });
  for (const perm of p) {
    assert.ok(!isClinicalPermission(perm), `super_admin unexpectedly holds ${perm}`);
    assert.ok(!perm.startsWith('patient:'), `super_admin unexpectedly holds ${perm}`);
  }
  assert.equal(can(p, 'clinical:read'), false);
  assert.equal(can(p, 'patient:read'), false);
  assert.equal(can(p, 'platform:organizations:manage'), true);
});

test('Org Admin is administrative, not clinical', () => {
  const p = perms({ roleKey: 'org_admin' });
  assert.equal(can(p, 'member:invite'), true);
  assert.equal(can(p, 'patient:read'), true);
  assert.equal(can(p, 'clinical:read'), false);
  assert.equal(can(p, 'clinical:sign'), false);
});

test('Doctor can read and sign clinical data; cannot manage members or platform', () => {
  const p = perms({ roleKey: 'doctor' });
  assert.equal(canAll(p, ['clinical:read', 'clinical:write', 'clinical:sign']), true);
  assert.equal(canAny(p, ['member:invite', 'member:update', 'platform:stats:read', 'role:manage']), false);
});

test('Clinic Owner & Doctor can manage their clinic and provide care', () => {
  const p = perms({ roleKey: 'clinic_owner_doctor' });
  assert.equal(canAll(p, ['clinical:sign', 'appointment:manage', 'organization:update', 'member:invite', 'role:assign_any']), true);
  assert.equal(portalFor({ roleKey: 'clinic_owner_doctor' }), 'doctor');
});

test('Patient role can never list other patients or see clinical permissions', () => {
  const p = perms({ roleKey: 'patient' });
  assert.equal(can(p, 'patient:read'), false);
  assert.equal(can(p, 'clinical:read'), false);
  assert.equal(can(p, 'self:profile:read'), true);
});

test('Platform roles cannot be smuggled in through Membership.roleKey', () => {
  assert.equal(perms({ roleKey: 'super_admin' }).size, 0);
  assert.equal(perms({ roleKey: 'ai_ops_admin' }).size, 0);
});

test('Org roles cannot be used as a platform role', () => {
  assert.equal(perms({ platformRole: 'doctor' }).size, 0);
  assert.equal(perms({ platformRole: 'org_admin' }).size, 0);
});

test('unknown role key denies everything', () => {
  assert.equal(perms({ roleKey: 'does_not_exist' }).size, 0);
});

test('custom role resolves only when the supplied role document matches the key', () => {
  const custom = { key: 'custom_triage', permissions: ['patient:read', 'platform:stats:read', 'bogus:perm'] };
  const ok = perms({ roleKey: 'custom_triage', customRole: custom });
  assert.equal(can(ok, 'patient:read'), true);
  assert.equal(can(ok, 'platform:stats:read'), false, 'platform permissions are filtered out of custom roles');
  assert.equal(can(ok, 'bogus:perm'), false);
  assert.equal(perms({ roleKey: 'custom_other', customRole: custom }).size, 0, 'mismatched key => deny');
  assert.equal(perms({ roleKey: 'custom_triage' }).size, 0, 'missing role document => deny');
});

test('can() fails closed on non-Set input', () => {
  assert.equal(can(undefined, 'patient:read'), false);
  assert.equal(can(['patient:read'], 'patient:read'), false);
});

test('anti-escalation: a delegate cannot hand out permissions they do not hold', () => {
  const delegate = resolvePermissions({ roleKey: 'custom_mgr', customRole: { key: 'custom_mgr', permissions: ['member:invite', 'role:manage', 'patient:read'] } });
  assert.equal(checkGrant(delegate, ['patient:read']).ok, true);
  const res = checkGrant(delegate, ['patient:read', 'clinical:sign']);
  assert.equal(res.ok, false);
  assert.deepEqual(res.notHeld, ['clinical:sign']);
});

test('org admin holds role:assign_any: may assign/compose any org-level permission, yet holds no clinical access itself', () => {
  const admin = perms({ roleKey: 'org_admin' });
  assert.equal(can(admin, 'role:assign_any'), true);
  assert.equal(can(admin, 'clinical:read'), false, 'administrative authority is not clinical access');
  assert.equal(checkGrant(admin, ['patient:read', 'clinical:sign', 'lab:manage']).ok, true);
});

test('role:assign_any is non-delegable and never unlocks platform permissions or unknown strings', () => {
  assert.equal(isGrantableToOrgRole('role:assign_any'), false);
  const admin = perms({ roleKey: 'org_admin' });
  assert.equal(checkGrant(admin, ['role:assign_any']).ok, false, 'cannot be placed in a custom role');
  assert.equal(checkGrant(admin, ['platform:organizations:manage']).ok, false);
  assert.equal(checkGrant(admin, ['bogus:perm']).ok, false);
  const custom = perms({ roleKey: 'custom_x', customRole: { key: 'custom_x', permissions: ['role:assign_any', 'patient:read'] } });
  assert.equal(can(custom, 'role:assign_any'), false, 'a custom role carrying it is filtered at resolution');
  assert.equal(can(custom, 'patient:read'), true);
  assert.ok(!SYSTEM_ROLES.super_admin.permissions.includes('role:assign_any'));
});

test('anti-escalation: platform permissions are never grantable to org roles, even by Super Admin', () => {
  const superAdmin = perms({ platformRole: 'super_admin' });
  const res = checkGrant(superAdmin, ['platform:organizations:manage']);
  assert.equal(res.ok, false);
  assert.deepEqual(res.notGrantable, ['platform:organizations:manage']);
  assert.ok(isPlatformPermission('ai:platform:manage'));
  assert.equal(isGrantableToOrgRole('ai:platform:manage'), false);
});

test('anti-escalation: unknown permission strings are rejected', () => {
  const res = checkGrant(perms({ roleKey: 'org_admin' }), ['patient:read', 'patient:*', '*']);
  assert.equal(res.ok, false);
  assert.deepEqual(res.unknown, ['patient:*', '*']);
});

test('role assignment: org admin can staff any org role; a delegate is capped at their own permissions', () => {
  const admin = perms({ roleKey: 'org_admin' });
  assert.equal(canAssignRole(admin, SYSTEM_ROLES.doctor.permissions), true);
  assert.equal(canAssignRole(admin, SYSTEM_ROLES.nurse.permissions), true);
  const delegate = resolvePermissions({ roleKey: 'custom_d', customRole: { key: 'custom_d', permissions: ['member:invite', 'patient:read', 'organization:read'] } });
  assert.equal(canAssignRole(delegate, SYSTEM_ROLES.doctor.permissions), false);
  assert.equal(canAssignRole(delegate, SYSTEM_ROLES.receptionist.permissions), false);
  assert.equal(canAssignRole(delegate, ['patient:read']), true);
});

test('org role keys exclude platform roles', () => {
  assert.ok(!ORG_ROLE_KEYS.includes('super_admin'));
  assert.ok(!ORG_ROLE_KEYS.includes('ai_ops_admin'));
  assert.ok(isSystemRole('doctor'));
});

test('portal routing by identity', () => {
  assert.equal(portalFor({ platformRole: 'super_admin' }), 'super-admin');
  assert.equal(portalFor({ platformRole: 'ai_ops_admin' }), 'ai-operations');
  assert.equal(portalFor({ roleKey: 'doctor' }), 'doctor');
  assert.equal(portalFor({ roleKey: 'patient' }), 'patient');
  assert.equal(portalFor({ patientAccount: true }), 'patient');
  assert.equal(portalFor({ roleKey: 'nurse' }), 'hospital');
  assert.equal(portalFor({ roleKey: 'custom_x' }), 'hospital');
  assert.equal(portalFor({}), null);
});
