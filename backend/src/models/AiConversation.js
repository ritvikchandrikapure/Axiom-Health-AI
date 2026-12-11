import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

/** A chat thread. Private to its owner: not even organization admins can read the content. */
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['patient_assistant', 'doctor_assistant'], required: true },
  title: { type: String, maxlength: 80 },
  messageCount: { type: Number, default: 0 },
  lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, userId: 1, kind: 1, lastMessageAt: -1 });

export const AiConversation = mongoose.models.AiConversation || mongoose.model('AiConversation', schema);
