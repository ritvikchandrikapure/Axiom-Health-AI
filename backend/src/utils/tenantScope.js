import { TenantIsolationError } from './httpErrors.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const PROTECTED_KEYS = new Set(['organizationId', '_id', '__v', 'createdAt', 'updatedAt']);
const UPDATE_OPERATORS = new Set(['$set', '$unset', '$inc', '$push', '$pull', '$addToSet', '$setOnInsert', '$currentDate']);

export function isValidId(v) {
  if (typeof v === 'string') return OBJECT_ID_RE.test(v);
  // Mongoose supplies BSON ObjectIds internally; never coerce arbitrary client objects.
  return Boolean(v && v._bsontype === 'ObjectId' && typeof v.toHexString === 'function' && OBJECT_ID_RE.test(v.toHexString()));
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Does a (possibly nested) filter pin organizationId to ONE concrete id? Looks at top level and inside $and only. */
export function queryHasTenant(filter, depth = 0) {
  if (depth > 32 || !isPlainObject(filter)) return false;
  // The value must be a concrete id. {$ne: X}, {$in: [...]}, undefined or null would match other tenants.
  if (Object.hasOwn(filter, 'organizationId')) return isValidId(filter.organizationId);
  if (Array.isArray(filter.$and)) return filter.$and.some(child => queryHasTenant(child, depth + 1));
  return false;
}

/** Allow only the aggregation stages currently used by scoped application analytics.
 * The sole foreign join is the membership -> global user identity lookup (by userId).
 * New foreign joins require explicit review; $facet cannot bypass the same policy.
 */
const LOCAL_STAGES = new Set(['$match', '$group', '$sort', '$skip', '$limit', '$count', '$project', '$unwind', '$facet']);
function safeStages(pipeline, allowMemberUserJoin, depth = 0) {
  if (depth > 8 || !Array.isArray(pipeline) || pipeline.length > 100) return false;
  return pipeline.every((stage, index) => {
    if (!isPlainObject(stage) || Object.keys(stage).length !== 1) return false;
    const [op, value] = Object.entries(stage)[0];
    if (op === '$lookup') {
      return depth === 0 && index === 1 && allowMemberUserJoin && isPlainObject(value) && Object.keys(value).length === 4 &&
        value.from === 'users' && value.localField === 'userId' && value.foreignField === '_id' && value.as === 'user';
    }
    if (!LOCAL_STAGES.has(op)) return false;
    if (op === '$facet' && (!isPlainObject(value) || !Object.values(value).every(branch => safeStages(branch, false, depth + 1)))) return false;
    return !['$where', '$function', '$accumulator'].some(key => containsKeyDeep(value, key));
  });
}
export function pipelineIsTenantScoped(pipeline, { allowMemberUserJoin = false } = {}) {
  if (!Array.isArray(pipeline) || pipeline.length === 0) return false;
  const first = pipeline[0];
  return isPlainObject(first) && isPlainObject(first.$match) && queryHasTenant(first.$match) && safeStages(pipeline, allowMemberUserJoin);
}

function containsKeyDeep(obj, key, depth = 0) {
  if (!isPlainObject(obj) && !Array.isArray(obj)) return false;
  if (depth > 32) throw new TenantIsolationError('caller filter nesting exceeds limit');
  if (Array.isArray(obj)) return obj.some((v) => containsKeyDeep(v, key, depth + 1));
  return Object.entries(obj).some(([k, v]) => k.split('.').includes(key) || containsKeyDeep(v, key, depth + 1));
}

/**
 * Build a filter that is ALWAYS pinned to the tenant. The caller's filter is nested under $and
 * so operators such as $or can never widen the tenant clause. A caller filter mentioning
 * organizationId anywhere is rejected outright rather than silently ignored.
 */
export function scopeFilter(organizationId, filter = {}) {
  if (!isValidId(organizationId)) throw new TenantIsolationError('scopeFilter called without a valid organizationId');
  if (!isPlainObject(filter)) throw new TenantIsolationError('scopeFilter requires a plain-object filter');
  if (containsKeyDeep(filter, 'organizationId')) throw new TenantIsolationError('caller filter may not reference organizationId');
  if (containsKeyDeep(filter, '$where') || containsKeyDeep(filter, '$function') || containsKeyDeep(filter, '$accumulator')) throw new TenantIsolationError('server-side JS operators are not allowed');
  const tenant = { organizationId };
  return Object.keys(filter).length ? { $and: [tenant, filter] } : tenant;
}

/** Remove server-owned fields from client-supplied create/update payloads. */
export function stripProtected(payload = {}) {
  if (!isPlainObject(payload)) return {};
  return Object.fromEntries(Object.entries(payload).filter(([k]) => !PROTECTED_KEYS.has(k.split('.')[0])));
}

/** Make an update document safe: allow only known operators and never touch protected paths. */
export function safeUpdate(update = {}) {
  if (!isPlainObject(update)) throw new TenantIsolationError('update must be a plain object');
  const keys = Object.keys(update);
  if (keys.some(k => k.startsWith('$')) && keys.some(k => !k.startsWith('$'))) {
    throw new TenantIsolationError('mixed operator and plain update syntax is not allowed');
  }
  const out = {};
  for (const [key, value] of Object.entries(update)) {
    if (key.startsWith('$')) {
      if (!UPDATE_OPERATORS.has(key)) throw new TenantIsolationError(`update operator ${key} is not allowed`);
      if (!isPlainObject(value)) throw new TenantIsolationError(`${key} must be an object`);
      const kept = Object.fromEntries(Object.entries(value).filter(([p]) => !PROTECTED_KEYS.has(p.split('.')[0])));
      if (Object.keys(kept).length !== Object.keys(value).length) {
        throw new TenantIsolationError('update may not modify protected fields');
      }
      out[key] = kept;
    } else if (!PROTECTED_KEYS.has(key.split('.')[0])) {
      out.$set = { ...(out.$set || {}), [key]: value };
    }
  }
  return out;
}

/**
 * Sanctioned data-access path for tenant-owned collections.
 * Every method pins organizationId; callers cannot choose another tenant.
 */
export function tenantRepo(Model, organizationId) {
  if (!isValidId(organizationId)) throw new TenantIsolationError('tenantRepo requires a valid organizationId');
  const orgId = String(organizationId);
  const f = (filter) => scopeFilter(orgId, filter);
  return Object.freeze({
    organizationId: orgId,
    find(filter = {}, { select, sort, skip, limit, populate, session } = {}) {
      let q = Model.find(f(filter));
      if (select) q = q.select(select);
      if (sort) q = q.sort(sort);
      if (skip) q = q.skip(skip);
      if (limit) q = q.limit(limit);
      if (populate) q = q.populate(populate);
      if (session) q = q.session(session);
      return q;
    },
    findOne(filter = {}, { select, populate, session } = {}) {
      let q = Model.findOne(f(filter));
      if (select) q = q.select(select);
      if (populate) q = q.populate(populate);
      if (session) q = q.session(session);
      return q;
    },
    async findById(id, opts = {}) {
      if (!isValidId(id)) return null;
      return this.findOne({ _id: id }, opts);
    },
    count(filter = {}) { return Model.countDocuments(f(filter)); },
    async create(data, { session } = {}) {
      const doc = { ...stripProtected(data), organizationId: orgId };
      const [created] = await Model.create([doc], session ? { session } : undefined);
      return created;
    },
    async updateById(id, update, { session } = {}) {
      if (!isValidId(id)) return null;
      return Model.findOneAndUpdate(f({ _id: id }), safeUpdate(update), { new: true, runValidators: true, ...(session ? { session } : {}) });
    },
    async deleteById(id, { session } = {}) {
      if (!isValidId(id)) return false;
      const res = await Model.deleteOne(f({ _id: id }), session ? { session } : undefined);
      return res.deletedCount === 1;
    },
  });
}
