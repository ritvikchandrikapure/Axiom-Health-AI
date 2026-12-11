import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;
const num = (min, max) => ({ type: Number, min, max });

/** A clinical visit record. Draft -> signed. A signed record is never edited in place: it is amended with a reason and history. */
const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
  visitDate: { type: Date, default: Date.now },
  chiefComplaint: { type: String, trim: true, maxlength: 500 },
  vitals: {
    _id: false,
    systolic: num(40, 300), diastolic: num(20, 200), heartRate: num(20, 300), temperatureC: num(25, 45),
    spo2: num(40, 100), weightKg: num(0.3, 500), heightCm: num(20, 260), respiratoryRate: num(4, 80),
  },
  diagnoses: [{ _id: false, description: { type: String, trim: true, maxlength: 200, required: true }, code: { type: String, trim: true, maxlength: 20 } }],
  notes: { type: String, trim: true, maxlength: 10000 },
  plan: { type: String, trim: true, maxlength: 4000 },
  status: { type: String, enum: ['draft', 'signed'], default: 'draft' },
  signedAt: Date,
  signedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  version: { type: Number, default: 1 },
  amendments: [{
    _id: false,
    version: Number, at: Date, by: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, maxlength: 500 }, changes: Schema.Types.Mixed,
  }],
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, patientId: 1, visitDate: -1 });
schema.index({ organizationId: 1, doctorUserId: 1, status: 1, visitDate: -1 });

export const Encounter = mongoose.models.Encounter || mongoose.model('Encounter', schema);
