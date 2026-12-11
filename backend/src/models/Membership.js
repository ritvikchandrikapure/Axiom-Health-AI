import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** Links a global User to one Organization with exactly one role. */
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  roleKey: { type: String, required: true, match: /^[a-z][a-z0-9_]{1,60}$/ }, // system role key or custom role key
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  accountDeletionSuspendedAt: { type: Date, select: false },
  branchIds: [{ type: Schema.Types.ObjectId, ref: 'OrganizationBranch' }],
  invitedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  joinedAt: Date,
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, userId: 1 }, { unique: true });
schema.index({ userId: 1, status: 1 });
schema.index({ organizationId: 1, roleKey: 1, status: 1 });

export const Membership = mongoose.models.Membership || mongoose.model('Membership', schema);
