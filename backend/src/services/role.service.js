import { randomBytes } from 'node:crypto';
import { ALL_PERMISSIONS, isGrantableToOrgRole, permissionGroupOf } from '../constants/permissions.js';
import { ORG_ROLE_KEYS, SYSTEM_ROLES, isOrgSystemRole, isSystemRole } from '../constants/roles.js';
import { Membership, Role } from '../models/index.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { canAssignRole, checkGrant } from '../utils/rbac.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';

/** Resolve a role key inside one organization: built-in org role or that org's custom role. */
export async function resolveRole(organizationId, roleKey) {
  if (isSystemRole(roleKey)) {
    if (!isOrgSystemRole(roleKey)) throw badRequest('That role cannot be assigned inside an organization', undefined, 'ROLE_NOT_ASSIGNABLE');
    return { key: roleKey, name: SYSTEM_ROLES[roleKey].label, permissions: SYSTEM_ROLES[roleKey].permissions, isSystem: true };
  }
  const custom = await tenantRepo(Role, organizationId).findOne({ key: roleKey }).lean();
  if (!custom) throw badRequest('Unknown role', undefined, 'UNKNOWN_ROLE');
  return { key: custom.key, name: custom.name, permissions: custom.permissions.filter(isGrantableToOrgRole), isSystem: false };
}

export async function listRoles(auth) {
  const custom = await tenantRepo(Role, auth.organizationId).find({}, { sort: { name: 1 } }).lean();
  const system = ORG_ROLE_KEYS.map((key) => ({ key, name: SYSTEM_ROLES[key].label, description: null, permissions: SYSTEM_ROLES[key].permissions, isSystem: true }));
  return [
    ...system,
    ...custom.map((r) => ({ id: String(r._id), key: r.key, name: r.name, description: r.description, permissions: r.permissions, isSystem: false })),
  ];
}

/** Permissions the caller may hand out (those they hold and that are valid for org roles), grouped for the UI. */
export function grantableCatalog(auth) {
  const groups = {};
  for (const p of ALL_PERMISSIONS) {
    if (!isGrantableToOrgRole(p) || !(auth.permissions.has('role:assign_any') || auth.permissions.has(p))) continue;
    (groups[permissionGroupOf(p)] ??= []).push(p);
  }
  return groups;
}

function assertGrantable(auth, permissions) {
  const unique = [...new Set(permissions)];
  const res = checkGrant(auth.permissions, unique);
  if (!res.ok) {
    throw forbidden('You can only grant permissions you hold yourself', 'PERMISSION_ESCALATION', {
      unknown: res.unknown, notGrantable: res.notGrantable, notHeld: res.notHeld,
    });
  }
  return unique;
}

export async function createRole(auth, input, ctx) {
  const permissions = assertGrantable(auth, input.permissions);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'role';
  const repo = tenantRepo(Role, auth.organizationId);
  if (await repo.findOne({ name: input.name })) throw conflict('A role with that name already exists', 'ROLE_NAME_TAKEN');
  const role = await repo.create({ key: `custom_${slug}_${randomBytes(2).toString('hex')}`, name: input.name, description: input.description, permissions, createdBy: auth.userId });
  await recordAudit({ ctx, auth, action: 'role.created', resourceType: 'role', resourceId: role._id, metadata: { key: role.key, permissions } });
  return { ...role.toObject(), id: String(role._id) };
}

export async function updateRole(auth, roleId, input, ctx) {
  const repo = tenantRepo(Role, auth.organizationId);
  const existing = await repo.findById(roleId);
  if (!existing) throw notFound('Role not found');
  // Cannot edit a role carrying permissions you do not hold (would let you reshape someone more powerful).
  if (!canAssignRole(auth.permissions, existing.permissions.filter(isGrantableToOrgRole))) throw forbidden('This role has permissions you do not hold', 'PERMISSION_ESCALATION');
  const update = { ...input };
  if (input.permissions) update.permissions = assertGrantable(auth, input.permissions);
  const role = await repo.updateById(roleId, update);
  await recordAudit({ ctx, auth, action: 'role.updated', resourceType: 'role', resourceId: roleId, metadata: { fields: Object.keys(input) } });
  return role.toObject();
}

export async function deleteRole(auth, roleId, ctx) {
  const repo = tenantRepo(Role, auth.organizationId);
  const existing = await repo.findById(roleId);
  if (!existing) throw notFound('Role not found');
  if (!canAssignRole(auth.permissions, existing.permissions.filter(isGrantableToOrgRole))) throw forbidden('This role has permissions you do not hold', 'PERMISSION_ESCALATION');
  const inUse = await tenantRepo(Membership, auth.organizationId).count({ roleKey: existing.key });
  if (inUse > 0) throw conflict(`${inUse} member(s) still have this role. Reassign them first.`, 'ROLE_IN_USE');
  await repo.deleteById(roleId);
  await recordAudit({ ctx, auth, action: 'role.deleted', resourceType: 'role', resourceId: roleId, metadata: { key: existing.key } });
}
