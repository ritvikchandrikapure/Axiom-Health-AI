import mongoose from 'mongoose';
import { queryHasTenant, pipelineIsTenantScoped } from '../../utils/tenantScope.js';
import { TenantIsolationError } from '../../utils/httpErrors.js';

const QUERY_OPS = [
  'find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'countDocuments', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'distinct',
];

/**
 * Explicit, greppable escape hatch for the few legitimate cross-tenant reads
 * (login membership lookup, platform statistics). Everything else must go through tenantRepo().
 */
export function unscoped(queryOrAggregate) {
  queryOrAggregate._skipTenant = true;
  return queryOrAggregate;
}

/**
 * Defense in depth. tenantRepo() is the sanctioned path; this plugin is the backstop that
 * makes a forgotten filter fail loudly instead of leaking another organization's data.
 */
export function tenantPlugin(schema, { required = true } = {}) {
  schema.add({
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required,
      immutable: true, // a document can never be moved to another tenant
      default: required ? undefined : null,
    },
  });

  for (const op of QUERY_OPS) {
    schema.pre(op, { document: false, query: true }, function tenantGuard() {
      if (this._skipTenant) return;
      if (!queryHasTenant(this.getFilter())) {
        throw new TenantIsolationError(`${this.model.modelName}.${op} executed without a concrete organizationId filter`);
      }
    });
  }

  schema.pre('aggregate', function tenantAggregateGuard() {
    if (this._skipTenant) return;
    if (!pipelineIsTenantScoped(this.pipeline(), { allowMemberUserJoin: this.model().modelName === 'Membership' })) {
      throw new TenantIsolationError(`${this.model().modelName}.aggregate rejected by tenant pipeline policy`);
    }
  });

  schema.pre('insertMany', function tenantInsertMany(next, docs) {
    if (required && Array.isArray(docs) && docs.some((d) => !d.organizationId)) {
      return next(new TenantIsolationError(`${this.modelName}.insertMany with a document missing organizationId`));
    }
    next();
  });
}
