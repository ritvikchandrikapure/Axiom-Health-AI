import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
const { Schema } = mongoose;
const schema = new Schema({
  patientId: { type: Schema.Types.ObjectId, required: true, ref: 'Patient' },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  title: { type: String, required: true, maxlength: 160 },
  instructions: { type: String, maxlength: 1200 },
  dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: { type: String, enum: ['pending', 'completed', 'cancelled'], default: 'pending' },
  closedAt: Date, closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, patientId: 1, dueDate: 1 });
export const FollowUp = mongoose.models.FollowUp || mongoose.model('FollowUp', schema);
