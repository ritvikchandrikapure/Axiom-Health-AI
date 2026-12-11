import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { EMERGENCY_TYPES, INCIDENT_STATES } from '../utils/emergency.js';
const { Schema } = mongoose;
const schema = new Schema({
  reporterUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clientRequestId: { type: String, required: true, immutable: true, maxlength: 36 },
  subject: { type: String, enum: ['self', 'other'], required: true },
  kind: { type: String, enum: EMERGENCY_TYPES, required: true },
  detailEnc: { type: String, required: true, select: false },
  status: { type: String, enum: INCIDENT_STATES, default: 'recorded' },
  acknowledgedAt: Date, acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt: Date, closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  expiresAt: { type: Date, required: true, immutable: true },
}, { timestamps: true });
schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, reporterUserId: 1, clientRequestId: 1 }, { unique: true });
schema.index({ organizationId: 1, status: 1, createdAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const EmergencyIncident = mongoose.models.EmergencyIncident || mongoose.model('EmergencyIncident', schema);
