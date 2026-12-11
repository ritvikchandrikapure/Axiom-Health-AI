import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
import { KINDS, STATES } from '../utils/connectedRules.js';
const { Schema } = mongoose;
const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, immutable: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clientRequestId: { type: String, required: true, immutable: true },
  kind: { type: String, enum: KINDS, required: true, immutable: true },
  status: { type: String, enum: STATES, default: 'requested' },
  detailEnc: { type: String, required: true, select: false, immutable: true },
  prescriptionId: { type: Schema.Types.ObjectId, ref: 'Prescription', immutable: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, createdBy: 1, clientRequestId: 1 }, { unique: true });
schema.index({ organizationId: 1, kind: 1, status: 1, createdAt: -1 });
schema.index({ organizationId: 1, patientId: 1, createdAt: -1 });
export const ConnectedRequest = mongoose.models.ConnectedRequest || mongoose.model('ConnectedRequest', schema);
