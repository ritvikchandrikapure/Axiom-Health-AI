import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';
const { Schema } = mongoose;
const schema = new Schema({
  ward: { type: String, required: true, maxlength: 80, immutable: true },
  wardKey: { type: String, required: true, immutable: true },
  total: { type: Number, required: true, min: 0, max: 10000 },
  available: { type: Number, required: true, min: 0, max: 10000 },
  revision: { type: Number, required: true, default: 0 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, wardKey: 1 }, { unique: true });
export const BedCapacity = mongoose.models.BedCapacity || mongoose.model('BedCapacity', schema);
