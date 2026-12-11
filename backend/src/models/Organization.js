import mongoose from 'mongoose';
import { ORGANIZATION_STATUSES } from '../utils/organizationLifecycle.js';

const { Schema } = mongoose;
export const ORG_TYPES = ['hospital', 'clinic', 'laboratory', 'pharmacy', 'diagnostic_center', 'other'];
export const ORG_STATUSES = ORGANIZATION_STATUSES;

const schema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/ },
  type: { type: String, enum: ORG_TYPES, default: 'hospital' },
  status: { type: String, enum: ORG_STATUSES, default: 'trial' },
  country: { type: String, default: 'IN', uppercase: true, minlength: 2, maxlength: 2 },
  timezone: { type: String, default: 'Asia/Kolkata', maxlength: 64 },
  contactEmail: { type: String, lowercase: true, trim: true, maxlength: 254 },
  contactPhone: { type: String, trim: true, maxlength: 32 },
  address: {
    line1: { type: String, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200 },
    city: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    postalCode: { type: String, trim: true, maxlength: 20 },
  },
  settings: {
    locale: { type: String, default: 'en-IN', maxlength: 16 },
    branding: {
      primaryColor: { type: String, match: /^#[0-9a-fA-F]{6}$/, default: '#0878C9' },
    },
    ai: {
      enabled: { type: Boolean, default: false },
    },
  },
  planKey: { type: String, default: 'trial', maxlength: 40 }, // subscription models arrive in Phase 10
  trialEndsAt: Date,
  suspension: {
    reason: { type: String, maxlength: 500 },
    at: Date,
    by: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  lifecycle: {
    reason: { type: String, maxlength: 500 },
    at: Date,
    by: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

schema.index({ status: 1, createdAt: -1 });
schema.index({ name: 1 });

export const Organization = mongoose.models.Organization || mongoose.model('Organization', schema);
