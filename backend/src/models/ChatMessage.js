import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { MAX_MESSAGE_LENGTH } from '../utils/consultationRules.js';

const { Schema } = mongoose;
export const CHAT_KINDS = ['text', 'file', 'system'];

/**
 * Transcript of an online consultation. Files are NOT stored here: they live in the storage adapter and are described
 * by a MedicalDocument, so a shared report also shows up in the patient's chart.
 */
const schema = new Schema({
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
  senderUserId: { type: Schema.Types.ObjectId, ref: 'User' }, // absent for system messages
  senderRole: { type: String, enum: ['patient', 'doctor', 'system'], required: true },
  kind: { type: String, enum: CHAT_KINDS, default: 'text' },
  body: { type: String, trim: true, maxlength: MAX_MESSAGE_LENGTH },
  file: {
    _id: false,
    documentId: { type: Schema.Types.ObjectId, ref: 'MedicalDocument' },
    originalName: { type: String, maxlength: 120 },
    contentType: { type: String, maxlength: 60 },
    size: Number,
  },
  /** Client-generated id so a resend after a dropped connection cannot create a duplicate message. */
  clientId: { type: String, maxlength: 64 },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, appointmentId: 1, _id: 1 });
schema.index({ organizationId: 1, appointmentId: 1, senderUserId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } }, name: 'idempotent_client_message' });

export const ChatMessage = mongoose.models.ChatMessage || mongoose.model('ChatMessage', schema);
