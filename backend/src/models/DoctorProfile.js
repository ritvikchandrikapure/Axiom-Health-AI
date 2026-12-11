import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { CONSULTATION_MODE_CHOICES, DEFAULT_CONSULTATION_MODES } from '../utils/consultationRules.js';

const { Schema } = mongoose;
export const SLOT_LENGTHS = [10, 15, 20, 30, 45, 60];

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  specialty: { type: String, trim: true, maxlength: 100 },
  qualifications: { type: String, trim: true, maxlength: 200 },
  registrationNumber: { type: String, trim: true, maxlength: 60 },
  bio: { type: String, trim: true, maxlength: 600 },
  consultationFee: { type: Number, min: 0, max: 1_000_000, default: 0 },
  slotMinutes: { type: Number, enum: SLOT_LENGTHS, default: 15 },
  acceptingAppointments: { type: Boolean, default: true },
  /** Which kinds of visit patients may book. Existing doctors default to in_person only (nothing changes until they opt in). */
  consultationModes: { type: [{ type: String, enum: CONSULTATION_MODE_CHOICES }], default: () => [...DEFAULT_CONSULTATION_MODES] },
  accountDeletionDisabledAt: { type: Date, select: false },
  weeklyAvailability: [{
    _id: false,
    day: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday, in the organization's time zone
    start: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
    end: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
  }],
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, userId: 1 }, { unique: true });

export const DoctorProfile = mongoose.models.DoctorProfile || mongoose.model('DoctorProfile', schema);
