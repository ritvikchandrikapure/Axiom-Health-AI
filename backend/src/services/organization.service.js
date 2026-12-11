import mongoose from 'mongoose';
import { Membership, Organization, Patient } from '../models/index.js';
import { notFound } from '../utils/httpErrors.js';
import { recordAudit } from './audit.service.js';

export async function getOrganization(auth) {
  const org = await Organization.findById(auth.organizationId).lean();
  if (!org) throw notFound('Organization not found');
  return org;
}

export async function updateOrganization(auth, input, ctx) {
  const { primaryColor, ...rest } = input;
  const $set = { ...rest, ...(primaryColor ? { 'settings.branding.primaryColor': primaryColor } : {}) };
  const org = await Organization.findOneAndUpdate({ _id: auth.organizationId }, { $set }, { new: true, runValidators: true }).lean();
  if (!org) throw notFound('Organization not found');
  await recordAudit({ ctx, auth, action: 'organization.updated', resourceType: 'organization', resourceId: auth.organizationId, metadata: { fields: Object.keys(input) } });
  return org;
}

export async function organizationStats(auth) {
  const orgId = new mongoose.Types.ObjectId(auth.organizationId);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [byRole, patients, newPatients] = await Promise.all([
    Membership.aggregate([{ $match: { organizationId: orgId, status: 'active' } }, { $group: { _id: '$roleKey', count: { $sum: 1 } } }]),
    Patient.countDocuments({ organizationId: auth.organizationId }),
    Patient.countDocuments({ organizationId: auth.organizationId, createdAt: { $gte: since } }),
  ]);
  const members = byRole.filter((r) => r._id !== 'patient');
  return {
    staffTotal: members.reduce((n, r) => n + r.count, 0),
    membersByRole: members.map((r) => ({ roleKey: r._id, count: r.count })).sort((a, b) => b.count - a.count),
    patientsTotal: patients,
    patientsLast30Days: newPatients,
  };
}
