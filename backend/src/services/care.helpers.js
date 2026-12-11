import { Patient, User } from '../models/index.js';
import { tenantRepo } from '../utils/tenantScope.js';

export async function userNameMap(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('firstName lastName').lean();
  return new Map(users.map((u) => [String(u._id), `${u.firstName} ${u.lastName}`]));
}

export async function patientMap(auth, ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const rows = await tenantRepo(Patient, auth.organizationId).find({ _id: { $in: unique } }, { select: 'firstName lastName mrn dateOfBirth' }).lean();
  return new Map(rows.map((p) => [String(p._id), p]));
}

export const isDuplicateKey = (err) => err?.code === 11000;
