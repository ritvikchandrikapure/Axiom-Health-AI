import { SYSTEM_ROLES, isSystemRole } from '../constants/roles.js';
import { isGrantableToOrgRole, isKnownPermission } from '../constants/permissions.js';

/**
 * Resolve the effective permission set for an authenticated context.
 * - System role keys resolve from code.
 * - Any other key must be a custom role document belonging to the SAME organization (verified by the caller's scoped lookup).
 * Unknown role => empty set (deny by default).
 */
export function resolvePermissions({ platformRole = 'none', roleKey = null, customRole = null } = {}) {
  const out = new Set();
  // Only roles whose scope is "platform" may appear here; an org role in this slot grants nothing.
  if (platformRole && isSystemRole(platformRole) && SYSTEM_ROLES[platformRole].scope === 'platform') {
    SYSTEM_ROLES[platformRole].permissions.forEach((p) => out.add(p));
  }
  if (roleKey) {
    if (isSystemRole(roleKey)) {
      if (SYSTEM_ROLES[roleKey].scope === 'organization') SYSTEM_ROLES[roleKey].permissions.forEach((p) => out.add(p));
    } else if (customRole && customRole.key === roleKey) {
      customRole.permissions.filter(isGrantableToOrgRole).forEach((p) => out.add(p));
    }
  }
  return out;
}

export const can = (permissions, permission) => permissions instanceof Set && permissions.has(permission);
export const canAll = (permissions, required) => required.every((p) => can(permissions, p));
export const canAny = (permissions, required) => required.some((p) => can(permissions, p));

/**
 * Anti-escalation: a grantor can only hand out permissions they hold themselves (unless they hold
 * the non-delegable role:assign_any), and only permissions that are valid for organization roles.
 * Returns { ok, unknown, notGrantable, notHeld }.
 */
export function checkGrant(grantorPermissions, requested) {
  const unknown = requested.filter((p) => !isKnownPermission(p));
  const notGrantable = requested.filter((p) => isKnownPermission(p) && !isGrantableToOrgRole(p));
  // Holders of role:assign_any (organization admins) may hand out any org-grantable permission; delegates may not exceed their own.
  const unrestricted = can(grantorPermissions, 'role:assign_any');
  const notHeld = unrestricted ? [] : requested.filter((p) => isGrantableToOrgRole(p) && !can(grantorPermissions, p));
  return { ok: !unknown.length && !notGrantable.length && !notHeld.length, unknown, notGrantable, notHeld };
}

/** Can `grantorPermissions` assign a member to a role carrying `targetRolePermissions`? */
export function canAssignRole(grantorPermissions, targetRolePermissions) {
  return checkGrant(grantorPermissions, [...targetRolePermissions]).ok;
}
