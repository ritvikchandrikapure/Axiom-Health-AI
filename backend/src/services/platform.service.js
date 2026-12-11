import { Membership, Organization, Patient, User, unscoped } from '../models/index.js';
import { notFound } from '../utils/httpErrors.js';
import { changeLifecycle } from './organizationLifecycle.service.js';
import { ORGANIZATION_STATUSES } from '../utils/organizationLifecycle.js';
import { escapeRegex, pageMeta, parsePagination } from '../utils/pagination.js';
import { isValidId } from '../utils/tenantScope.js';

/**
 * Platform (Super Admin) queries. Cross-tenant by nature, so every read here is explicit via unscoped().
 * Only COUNTS and organization metadata are exposed. No patient or clinical content is ever returned.
 */
export async function platformStats() {
  const [byStatus, users, memberships, patients] = await Promise.all([
    Organization.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    User.countDocuments({}),
    unscoped(Membership.countDocuments({ status: 'active' })),
    unscoped(Patient.countDocuments({})),
  ]);
  const orgs = Object.fromEntries(byStatus.map((r) => [r._id, r.count]));
  return {
    organizationsByStatus: ORGANIZATION_STATUSES.map((status) => ({ status, count: orgs[status] ?? 0 })),
    organizationsTotal: byStatus.reduce((n, r) => n + r.count, 0),
    usersTotal: users,
    activeMemberships: memberships,
    patientRecordsTotal: patients,
  };
}

export async function listOrganizations(query) {
  const paging = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const re = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$or = [{ name: re }, { slug: re }, { contactEmail: re }];
  }
  const [items, total] = await Promise.all([
    Organization.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
    Organization.countDocuments(filter),
  ]);
  const ids = items.map((o) => o._id);
  const counts = ids.length
    ? await Membership.collection.aggregate([ // raw driver on purpose: platform-wide counts, no tenant filter
      { $match: { organizationId: { $in: ids }, status: 'active' } },
      { $group: { _id: '$organizationId', n: { $sum: 1 } } },
    ]).toArray()
    : [];
  const byOrg = new Map(counts.map((c) => [String(c._id), c.n]));
  return { items: items.map((o) => ({ ...o, activeMembers: byOrg.get(String(o._id)) ?? 0 })), meta: pageMeta(paging, total) };
}

export async function setOrganizationStatus(auth, orgId, { status, reason }, ctx) {
  if (!isValidId(orgId)) throw notFound('Organization not found');
  return changeLifecycle(auth, orgId, { status, reason }, ctx, 'platform');
}
