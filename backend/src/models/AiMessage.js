import mongoose from 'mongoose';
import { tenantPlugin } from './plugins/tenantPlugin.js';

const { Schema } = mongoose;

const schema = new Schema({
  conversationId: { type: Schema.Types.ObjectId, ref: 'AiConversation', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 12000 },
  flags: {
    _id: false,
    providerAcknowledged: Boolean, emergency: Boolean, escalate: Boolean, blocked: { type: String, enum: ['identity', 'dosing'] }, redactions: Number,
  },
  usage: { _id: false, inputTokens: Number, outputTokens: Number },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.plugin(tenantPlugin);
schema.index({ organizationId: 1, conversationId: 1, createdAt: 1 });

export const AiMessage = mongoose.models.AiMessage || mongoose.model('AiMessage', schema);
