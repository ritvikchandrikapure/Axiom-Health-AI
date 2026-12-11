import { Appointment, Organization } from '../models/index.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { isOwnerRole, lifecycleTransition, RETIRED_DEMO_SLUG } from '../utils/organizationLifecycle.js';
import { withOrganizationBookingLock } from '../utils/organizationBookingLock.js';
import { getIo } from '../realtime/registry.js';
import { recordAudit } from './audit.service.js';

export async function changeLifecycle(auth, orgId, input, ctx, actor) {
  return withOrganizationBookingLock(orgId, () => changeLifecycleLocked(auth, orgId, input, ctx, actor));
}

async function changeLifecycleLocked(auth, orgId, input, ctx, actor) {
  if (actor === 'owner' ? (!isOwnerRole(auth.roleKey) || String(auth.organizationId) !== String(orgId)) : actor !== 'platform' || auth.platformRole !== 'super_admin') throw forbidden();
  const org = await Organization.findById(orgId).lean();
  if (!org) throw notFound('Organization not found');
  const { status, reason } = input;
  if (org.slug === RETIRED_DEMO_SLUG && status === 'active') throw conflict('The retired demo cannot be reactivated');
  if (!lifecycleTransition(org.status, status, actor)) throw conflict('This status change is not allowed', 'INVALID_ORGANIZATION_TRANSITION');
  if (actor === 'owner') {
    if (input.confirmName !== org.name) throw badRequest('Enter the exact organization name to confirm');
    // Do not voluntarily abandon patients with unresolved appointments/consultations.
    if (await tenantRepo(Appointment, orgId).findOne({ status: { $in: ['scheduled', 'checked_in'] } })) throw conflict('Resolve all scheduled and checked-in appointments (including past appointments) and arrange patient handover before closing or deactivating.', 'OPEN_APPOINTMENTS');
  }
  const now = new Date();
  const update = { $set: { status, lifecycle: { reason: reason || 'Platform reactivation', at: now, by: auth.userId } } };
  if (status === 'suspended') update.$set.suspension = { reason, at: now, by: auth.userId };
  else update.$unset = { suspension: '' };
  // Compare-and-set protects against concurrent conflicting status changes.
  const updated = await Organization.findOneAndUpdate({ _id: orgId, status: org.status }, update, { new: true, runValidators: true }).lean();
  if (!updated) throw conflict('Organization status changed. Refresh and retry.', 'STATUS_CHANGED');
  if (status !== 'active') {
    for (const socket of getIo()?.sockets?.sockets?.values() ?? []) {
      if (String(socket.data.auth?.organizationId) === String(orgId)) { socket.emit('auth:expired'); socket.disconnect(true); }
    }
  }
  const action = actor === 'platform' ? `platform.organization.${status === 'suspended' ? 'suspended' : 'reactivated'}` : `organization.lifecycle.${status}`;
  await recordAudit({ ctx, auth, organizationId: orgId, action, resourceType: 'organization', resourceId: orgId, metadata: { from: org.status, to: status, actor, reason } });
  return updated;
}

// Exact known seed identity only. Never delete charts, appointments, accounts or files.
export async function retireAxiomDemo() {
  const org = await Organization.findOneAndUpdate({ slug: RETIRED_DEMO_SLUG, name: 'Axiom Demo Hospital', contactEmail: 'contact@axiom-demo-hospital.example', status: { $ne: 'closed' } }, { $set: { status: 'closed', lifecycle: { reason: 'Retired synthetic demo facility', at: new Date() } }, $unset: { suspension: '' } }, { new: true, runValidators: true }).lean();
  if (org) await recordAudit({ organizationId: org._id, action: 'organization.demo_retired', resourceType: 'organization', resourceId: org._id });
  return Boolean(org);
}
