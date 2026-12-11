import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const Counter = mongoose.models.Counter || mongoose.model('Counter', schema);

/** Atomic per-tenant sequence (used for MRNs). Safe under concurrency: $inc on a single document. */
export async function nextSequence(organizationId, name, { session } = {}) {
  const doc = await Counter.findOneAndUpdate(
    { organizationId, name },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true, ...(session ? { session } : {}) },
  );
  return doc.seq;
}
