import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

const schema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  code: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z0-9_-]{2,20}$/ },
  isMain: { type: Boolean, default: false },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  timezone: { type: String, default: 'Asia/Kolkata', maxlength: 64 },
  phone: { type: String, trim: true, maxlength: 32 },
  address: {
    line1: { type: String, trim: true, maxlength: 200 },
    city: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    postalCode: { type: String, trim: true, maxlength: 20 },
  },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, code: 1 }, { unique: true });
schema.index({ organizationId: 1, status: 1 });

export const OrganizationBranch = mongoose.models.OrganizationBranch || mongoose.model('OrganizationBranch', schema);
