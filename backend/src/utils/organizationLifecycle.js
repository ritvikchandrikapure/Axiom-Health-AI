export const LIVE_ORGANIZATION_STATUSES = ['trial', 'active'];
export const ORGANIZATION_STATUSES = [...LIVE_ORGANIZATION_STATUSES, 'deactivated', 'suspended', 'closed'];
export const RETIRED_DEMO_SLUG = 'axiom-demo-hospital';
export const isLiveOrganization = status => LIVE_ORGANIZATION_STATUSES.includes(status);
export function lifecycleTransition(current, target, actor) {
  if (current === target || current === 'closed') return false;
  if (actor === 'owner') return isLiveOrganization(current) && ['deactivated', 'closed'].includes(target);
  if (actor === 'platform') return (target === 'suspended' && (isLiveOrganization(current) || current === 'deactivated')) || (target === 'active' && ['deactivated', 'suspended'].includes(current));
  return false;
}
export const isOwnerRole = role => ['org_admin', 'clinic_owner_doctor'].includes(role);
export function historicalPatientAllowed(auth) {
  return auth.platformRole === 'none' && (auth.roleKey === 'patient' || (!auth.roleKey && Boolean(auth.user?.isPatientAccount)));
}
