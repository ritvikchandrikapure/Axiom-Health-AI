import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;
export const AUDIT_CATEGORIES = ['auth', 'admin', 'phi', 'system'];

/**
 * Append-only. Platform-level events have organizationId = null.
 * "phi" category = access to patient information; visible to the owning organization only.
 */
const schema = new Schema({
  actorUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  actorRole: { type: String, maxlength: 80 },
  action: { type: String, required: true, maxlength: 120 },
  category: { type: String, enum: AUDIT_CATEGORIES, default: 'admin' },
  resourceType: { type: String, maxlength: 60 },
  resourceId: { type: String, maxlength: 64 },
  outcome: { type: String, enum: ['success', 'failure'], default: 'success' },
  ip: { type: String, maxlength: 64 },
  userAgent: { type: String, maxlength: 300 },
  requestId: { type: String, maxlength: 64 },
  metadata: { type: Schema.Types.Mixed },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.plugin(tenantPlugin, { required: false });
schema.index({ organizationId: 1, createdAt: -1 });
schema.index({ organizationId: 1, category: 1, createdAt: -1 });
schema.index({ actorUserId: 1, createdAt: -1 });
schema.index({ action: 1, createdAt: -1 });

const immutable = () => { throw new Error('Audit logs are append-only'); };
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne', 'findOneAndDelete', 'deleteMany']) {
  schema.pre(op, { document: false, query: true }, immutable);
}
schema.pre('deleteOne', { document: false, query: true }, immutable);
schema.pre('save', function blockUpdates() { if (!this.isNew) throw new Error('Audit logs are append-only'); });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', schema);
