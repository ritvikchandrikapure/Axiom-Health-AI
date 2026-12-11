import mongoose from 'mongoose';

const { Schema } = mongoose;

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  outcome: { type: String, enum: ['success', 'failure', 'mfa_required', 'locked'], required: true },
  reason: { type: String, maxlength: 80 },
  ip: { type: String, maxlength: 64 },
  userAgent: { type: String, maxlength: 300 },
  deviceId: { type: String, maxlength: 64 },
  isNewDevice: { type: Boolean, default: false },
}, { timestamps: { createdAt: true, updatedAt: false } });

schema.index({ userId: 1, createdAt: -1 });
schema.index({ userId: 1, outcome: 1, deviceId: 1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 400 }); // ~13 months

export const LoginHistory = mongoose.models.LoginHistory || mongoose.model('LoginHistory', schema);
