/**
 * Permission catalog. Format: "<resource>:<action>".
 * Groups marked "reserved" are granted to roles now so the matrix is stable,
 * but their endpoints arrive in later phases.
 */
export const PERMISSION_GROUPS = Object.freeze({
  platform: [
    'platform:organizations:read',
    'platform:organizations:manage',
    'platform:stats:read',
    'platform:audit:read',
  ],
  ai: ['ai:platform:read', 'ai:platform:manage'],
  organization: ['organization:read', 'organization:update'],
  member: ['member:read', 'member:invite', 'member:update'],
  // role:assign_any = organization-admin authority to assign/compose ANY organization-level role.
  // It is non-delegable: it can never be placed in a custom role, so only built-in org admins hold it.
  role: ['role:read', 'role:manage', 'role:assign_any'],
  audit: ['audit:read'],
  patient: ['patient:read', 'patient:create', 'patient:update'],
  self: ['self:profile:read', 'self:profile:update'],
  // patient-only self-service (not part of `self`, so staff roles do not carry them)
  selfCare: ['self:appointments:manage', 'self:records:read', 'self:ai:use'],
  // organization-level AI: admins decide whether AI is on; clinicians may use the clinical assistant
  aiOrg: ['ai:org:manage', 'ai:clinical:use'],
  // reserved for later phases
  clinical: ['clinical:read', 'clinical:write', 'clinical:sign'],
  appointment: ['appointment:read', 'appointment:manage'],
  emergency: ['emergency:review'],
  lab: ['lab:read', 'lab:order', 'lab:manage'],
  pharmacy: ['pharmacy:read', 'pharmacy:manage'],
  bed: ['bed:read', 'bed:manage'],
  billing: ['billing:read', 'billing:manage'],
  operations: ['operations:read', 'operations:manage', 'operations:feedback'],
});

export const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSION_GROUPS).flat());
const ALL_SET = new Set(ALL_PERMISSIONS);

export const isKnownPermission = (p) => typeof p === 'string' && ALL_SET.has(p);
export const isClinicalPermission = (p) => p.startsWith('clinical:');
/** Platform-level permissions can never be granted through an organization role. */
export const isPlatformPermission = (p) => p.startsWith('platform:') || p.startsWith('ai:platform:');
export const NON_DELEGABLE = Object.freeze(['role:assign_any']);
export const isGrantableToOrgRole = (p) => isKnownPermission(p) && !isPlatformPermission(p) && !NON_DELEGABLE.includes(p);

export const permissionGroupOf = (p) => p.split(':')[0];
