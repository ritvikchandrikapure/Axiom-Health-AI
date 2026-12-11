import { AuditLog, unscoped } from '../models/index.js';
import { logger } from '../config/logger.js';
import { redact } from '../utils/redact.js';
import { parsePagination, pageMeta } from '../utils/pagination.js';
import { scopeFilter } from '../utils/tenantScope.js';

/**
 * Append an audit record. Metadata is redacted before storage.
 * strict=true makes a failed write throw (use for PHI access: no log, no data).
 */
export async function recordAudit({
  ctx, auth, userId, organizationId, action, category = 'admin', resourceType, resourceId,
  outcome = 'success', metadata, strict = false, session,
}) {
  const doc = {
    organizationId: organizationId ?? auth?.organizationId ?? null,
    actorUserId: userId ?? auth?.userId,
    actorRole: auth ? (auth.platformRole !== 'none' ? auth.platformRole : auth.roleKey) : undefined,
    action, category, resourceType, resourceId: resourceId ? String(resourceId) : undefined, outcome,
    ip: ctx?.ip, userAgent: ctx?.userAgent?.slice(0, 300), requestId: ctx?.requestId,
    metadata: metadata ? redact(metadata) : undefined,
  };
  try {
    await AuditLog.create([doc], session ? { session } : undefined);
  } catch (err) {
    logger.error('audit_write_failed', { action, error: err.message });
    if (strict) throw err;
  }
}

function buildFilter(q) {
  const f = {};
  if (q.action) f.action = { $regex: `^${q.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` };
  if (q.category) f.category = q.category;
  if (q.actorUserId) f.actorUserId = q.actorUserId;
  if (q.from || q.to) f.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  return f;
}

export async function listOrgAudit(organizationId, query) {
  const paging = parsePagination(query);
  const filter = scopeFilter(organizationId, buildFilter(query));
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).populate('actorUserId', 'firstName lastName email').lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(paging, total) };
}

/** Platform view. PHI-access events are excluded: Super Admin never sees who read which patient. */
export async function listPlatformAudit(query) {
  const paging = parsePagination(query);
  const filter = { ...buildFilter(query) };
  filter.category = query.category && query.category !== 'phi' ? query.category : { $ne: 'phi' };
  const [items, total] = await Promise.all([
    unscoped(AuditLog.find(filter)).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).populate('actorUserId', 'firstName lastName email').lean(),
    unscoped(AuditLog.countDocuments(filter)),
  ]);
  return { items, meta: pageMeta(paging, total) };
}
