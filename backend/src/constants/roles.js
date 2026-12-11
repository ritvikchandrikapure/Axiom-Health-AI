import { PERMISSION_GROUPS as G } from './permissions.js';

const ORG_BASE = ['organization:read'];

/**
 * System roles. Authorization for system roles is resolved from this file (code),
 * never from the database, so a data change cannot silently widen a built-in role.
 * scope "platform" roles live on User.platformRole; "organization" roles live on Membership.roleKey.
 */
export const SYSTEM_ROLES = Object.freeze({
  super_admin: {
    scope: 'platform',
    label: 'Super Admin',
    // Deliberately NO clinical:*, patient:* or organization-internal permissions.
    permissions: [...G.platform, ...G.ai, ...G.self],
  },
  ai_ops_admin: {
    scope: 'platform',
    label: 'AI Operations Admin',
    permissions: ['ai:platform:read', 'ai:platform:manage', 'platform:stats:read', ...G.self],
  },
  org_admin: {
    scope: 'organization',
    label: 'Organization Admin',
    // Administrative, not clinical: no clinical:* by default.
    permissions: [
      ...ORG_BASE, 'organization:update', ...G.member, ...G.role, ...G.audit, ...G.patient, ...G.operations,
      'appointment:read', 'appointment:manage', 'emergency:review', 'billing:read', 'billing:manage', ...G.bed,
      'lab:read', 'pharmacy:read', 'ai:org:manage', ...G.self,
    ],
  },
  doctor: {
    scope: 'organization',
    label: 'Doctor',
    permissions: [
      ...ORG_BASE, ...G.patient, ...G.clinical, 'appointment:read', 'appointment:manage', 'emergency:review',
      'lab:read', 'lab:order', 'bed:read', 'ai:clinical:use', ...G.self,
    ],
  },
  clinic_owner_doctor: {
    scope: 'organization',
    label: 'Clinic Owner & Doctor',
    permissions: [
      ...ORG_BASE, 'organization:update', ...G.member, ...G.role, ...G.audit, ...G.patient, ...G.operations,
      'appointment:read', 'appointment:manage', 'emergency:review', 'billing:read', 'billing:manage', ...G.bed,
      'lab:read', 'lab:order', 'lab:manage', 'pharmacy:read', 'pharmacy:manage',
      ...G.clinical, ...G.aiOrg, ...G.self,
    ],
  },
  nurse: {
    scope: 'organization',
    label: 'Nurse',
    permissions: [
      ...ORG_BASE, 'patient:read', 'patient:update', 'clinical:read', 'clinical:write',
      'appointment:read', 'emergency:review', 'lab:read', 'bed:read', ...G.self,
    ],
  },
  receptionist: {
    scope: 'organization',
    label: 'Receptionist',
    permissions: [
      ...ORG_BASE, 'patient:read', 'patient:create', 'patient:update',
      'appointment:read', 'appointment:manage', 'billing:read', 'bed:read', ...G.self,
    ],
  },
  lab_technician: {
    scope: 'organization',
    label: 'Lab Technician',
    permissions: [...ORG_BASE, 'patient:read', 'lab:read', 'lab:manage', ...G.self],
  },
  pharmacist: {
    scope: 'organization',
    label: 'Pharmacist',
    permissions: [...ORG_BASE, 'patient:read', 'pharmacy:read', 'pharmacy:manage', ...G.self],
  },
  billing_staff: {
    scope: 'organization',
    label: 'Billing Staff',
    permissions: [...ORG_BASE, 'patient:read', 'billing:read', 'billing:manage', ...G.self],
  },
  patient: {
    scope: 'organization',
    label: 'Patient',
    // Patients never get patient:read (listing other people's records); only self-scoped access.
    permissions: [...ORG_BASE, ...G.self, ...G.selfCare],
  },
});

export const PLATFORM_ROLE_KEYS = Object.freeze(['super_admin', 'ai_ops_admin']);
export const ORG_ROLE_KEYS = Object.freeze(
  Object.entries(SYSTEM_ROLES).filter(([, r]) => r.scope === 'organization').map(([k]) => k),
);
export const ORG_ADMIN_ROLE_KEYS = Object.freeze(['org_admin', 'clinic_owner_doctor']);
export const isSystemRole = (key) => Object.hasOwn(SYSTEM_ROLES, key);
export const isOrgSystemRole = (key) => isSystemRole(key) && SYSTEM_ROLES[key].scope === 'organization';
