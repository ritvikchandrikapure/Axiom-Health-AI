import { Patient, nextSequence } from '../models/index.js';
import { runInTransaction } from '../config/db.js';
import { conflict, notFound } from '../utils/httpErrors.js';
import { escapeRegex, pageMeta, parsePagination } from '../utils/pagination.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';

const repoFor = (auth) => tenantRepo(Patient, auth.organizationId);

export async function listPatients(auth, query, ctx) {
  const paging = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const re = { $regex: `^${escapeRegex(query.search)}`, $options: 'i' }; // anchored prefix: index-friendly, no ReDoS
    filter.$or = [{ firstName: re }, { lastName: re }, { mrn: re }, { phone: re }];
  }
  const repo = repoFor(auth);
  const [items, total] = await Promise.all([
    repo.find(filter, { sort: { lastName: 1, firstName: 1 }, skip: paging.skip, limit: paging.limit }).lean(),
    repo.count(filter),
  ]);
  await recordAudit({ ctx, auth, action: 'patient.list', category: 'phi', resourceType: 'patient', metadata: { returned: items.length, search: Boolean(query.search) } });
  return { items, meta: pageMeta(paging, total) };
}

export async function getPatient(auth, id, ctx) {
  const patient = await repoFor(auth).findById(id, {}).then((p) => p?.toObject());
  if (!patient) throw notFound('Patient not found');
  await recordAudit({ ctx, auth, action: 'patient.read', category: 'phi', resourceType: 'patient', resourceId: id, strict: true });
  return patient;
}

export async function createPatient(auth, input, ctx) {
  const patient = await runInTransaction(async (session) => {
    const seq = await nextSequence(auth.organizationId, 'patient', { session });
    return repoFor(auth).create({ ...input, mrn: `P-${String(seq).padStart(6, '0')}`, createdBy: auth.userId }, { session });
  });
  await recordAudit({ ctx, auth, action: 'patient.created', category: 'phi', resourceType: 'patient', resourceId: patient._id });
  return patient.toObject();
}

export async function updatePatient(auth, id, input, ctx) {
  const patient = await repoFor(auth).updateById(id, input);
  if (!patient) throw notFound('Patient not found');
  await recordAudit({ ctx, auth, action: 'patient.updated', category: 'phi', resourceType: 'patient', resourceId: id, metadata: { fields: Object.keys(input) } });
  return patient.toObject();
}

/** A patient's own record, found by the authenticated user id inside the active organization. */
export async function getOwnProfile(auth) {
  const patient = await repoFor(auth).findOne({ userId: auth.userId }).lean();
  if (!patient) throw notFound('No patient profile is linked to your account');
  return patient;
}

export async function updateOwnProfile(auth, input, ctx) {
  const own = await repoFor(auth).findOne({ userId: auth.userId }).lean();
  if (!own) throw notFound('No patient profile is linked to your account');
  if (input.dateOfBirth && own.dateOfBirth) {
    throw conflict('Your date of birth is already recorded. Contact your clinic if it needs correction.', 'DOB_ALREADY_SET');
  }
  const patient = await repoFor(auth).updateById(own._id, input);
  await recordAudit({ ctx, auth, action: 'patient.self_updated', category: 'phi', resourceType: 'patient', resourceId: own._id, metadata: { fields: Object.keys(input) } });
  return patient.toObject();
}
