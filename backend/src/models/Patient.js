import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;
export const GENDERS = ['female', 'male', 'other', 'unknown'];
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'];

/** Demographic patient record. Clinical content (encounters, notes, etc.) arrives with the EHR phase. */
const schema = new Schema({
  mrn: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User' }, // set when the patient has a portal login
  firstName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  dateOfBirth: { type: Date, validate: { validator: (d) => d <= new Date(), message: 'Date of birth cannot be in the future' } },
  gender: { type: String, enum: GENDERS, default: 'unknown' },
  bloodGroup: { type: String, enum: BLOOD_GROUPS, default: 'unknown' },
  phone: { type: String, trim: true, maxlength: 32 },
  email: { type: String, lowercase: true, trim: true, maxlength: 254 },
  address: {
    line1: { type: String, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200 },
    city: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    postalCode: { type: String, trim: true, maxlength: 20 },
  },
  emergencyContact: {
    name: { type: String, trim: true, maxlength: 120 },
    relationship: { type: String, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 32 },
  },
  emergencyIdHash: { type: String, select: false },
  emergencyIdIncludesIntake: { type: Boolean, select: false },
  emergencyIdExpiresAt: { type: Date, select: false },
  allergies: [{
    substance: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    reaction: { type: String, trim: true, maxlength: 200 },
    severity: { type: String, enum: ['mild', 'moderate', 'severe'], default: 'moderate' },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    recordedAt: { type: Date, default: Date.now },
  }],
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  branchId: { type: Schema.Types.ObjectId, ref: 'OrganizationBranch' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, emergencyIdHash: 1 }, { unique: true, partialFilterExpression: { emergencyIdHash: { $type: 'string' } } });
schema.index({ organizationId: 1, mrn: 1 }, { unique: true });
schema.index({ organizationId: 1, userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } });
schema.index({ organizationId: 1, lastName: 1, firstName: 1 });
schema.index({ organizationId: 1, phone: 1 });
schema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const Patient = mongoose.models.Patient || mongoose.model('Patient', schema);
