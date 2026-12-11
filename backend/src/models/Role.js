import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** Custom, organization-defined roles. Built-in roles live in code (constants/roles.js). */
const schema = new Schema({
  key: { type: String, required: true, match: /^custom_[a-z0-9_]{2,50}$/ },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 300 },
  permissions: { type: [String], default: [] },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, key: 1 }, { unique: true });
schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const Role = mongoose.models.Role || mongoose.model('Role', schema);
