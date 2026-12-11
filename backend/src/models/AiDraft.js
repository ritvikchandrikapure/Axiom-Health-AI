import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** Every clinical AI output is stored as a draft that a human must review. Nothing here writes to a signed record. */
const schema = new Schema({
  kind: { type: String, enum: ['chart_summary', 'note_draft', 'document_extraction'], required: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  documentId: { type: Schema.Types.ObjectId, ref: 'MedicalDocument' },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['pending_review', 'approved', 'rejected'], default: 'pending_review' },
  output: { type: Schema.Types.Mixed, required: true },
  reviewedOutput: Schema.Types.Mixed, // what the clinician actually approved (may differ from the AI's output)
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  model: { type: String, maxlength: 80 },
  usage: { _id: false, inputTokens: Number, outputTokens: Number },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, requestedBy: 1, status: 1, createdAt: -1 });
schema.index({ organizationId: 1, patientId: 1, kind: 1, createdAt: -1 });

export const AiDraft = mongoose.models.AiDraft || mongoose.model('AiDraft', schema);
