import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  encounterId: { type: Schema.Types.ObjectId, ref: 'Encounter' },
  rxNumber: { type: String },
  items: {
    type: [{
      _id: false,
      medicine: { type: String, trim: true, required: true, maxlength: 120 },
      dosage: { type: String, trim: true, required: true, maxlength: 60 },
      frequency: { type: String, trim: true, required: true, maxlength: 60 },
      durationDays: { type: Number, min: 1, max: 365, required: true },
      instructions: { type: String, trim: true, maxlength: 200 },
    }],
    validate: [(v) => v.length >= 1 && v.length <= 20, 'A prescription needs 1-20 items'],
  },
  notes: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['draft', 'issued', 'cancelled'], default: 'draft' },
  issuedAt: Date,
  cancelledAt: Date,
  cancelReason: { type: String, maxlength: 300 },
  allergyOverride: { _id: false, acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' }, conflicts: Schema.Types.Mixed },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, rxNumber: 1 }, { unique: true, partialFilterExpression: { rxNumber: { $type: 'string' } } });
schema.index({ organizationId: 1, patientId: 1, createdAt: -1 });
schema.index({ organizationId: 1, doctorUserId: 1, status: 1 });

export const Prescription = mongoose.models.Prescription || mongoose.model('Prescription', schema);
