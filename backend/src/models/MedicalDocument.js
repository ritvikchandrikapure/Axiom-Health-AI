import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** Metadata for an uploaded report/prescription. The bytes live in the storage adapter, never in this collection. */
const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  originalName: { type: String, required: true, maxlength: 120 },
  contentType: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], required: true },
  size: { type: Number, required: true },
  sha256: { type: String, required: true },
  storageKey: { type: String, required: true, select: false }, // never exposed through the API
  note: { type: String, maxlength: 300 },
  status: { type: String, enum: ['uploaded', 'extracted', 'verified'], default: 'uploaded' },
  verifiedData: Schema.Types.Mixed, // clinician-verified extraction
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  verifiedAt: Date,
  reviewNote: { type: String, maxlength: 1200 },
  reviewedAt: Date,
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, patientId: 1, createdAt: -1 });
schema.index({ organizationId: 1, sha256: 1 });

export const MedicalDocument = mongoose.models.MedicalDocument || mongoose.model('MedicalDocument', schema);
