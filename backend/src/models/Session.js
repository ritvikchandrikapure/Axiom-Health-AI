import mongoose from 'mongoose';

const { Schema } = mongoose;

/** One row per signed-in device. The refresh token itself is never stored, only its SHA-256. */
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null }, // active org context
  refreshTokenHash: { type: String, required: true, unique: true },
  previousRefreshTokenHash: { type: String },
  rotatedAt: Date,
  userAgent: { type: String, maxlength: 300 },
  ip: { type: String, maxlength: 64 },
  deviceId: { type: String, maxlength: 64 },
  lastUsedAt: Date,
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
  revokedReason: { type: String, maxlength: 60 },
}, { timestamps: true });

schema.index({ userId: 1, revokedAt: 1, expiresAt: -1 });
schema.index({ previousRefreshTokenHash: 1 }, { sparse: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL cleanup

export const Session = mongoose.models.Session || mongoose.model('Session', schema);
