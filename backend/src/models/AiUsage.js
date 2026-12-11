import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** Counters only (no content): powers quotas, the org usage view and AI Operations analytics. */
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // UTC day
  requests: { type: Number, default: 0 },
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, userId: 1, day: 1 }, { unique: true });
schema.index({ organizationId: 1, day: 1 });

export const AiUsage = mongoose.models.AiUsage || mongoose.model('AiUsage', schema);
