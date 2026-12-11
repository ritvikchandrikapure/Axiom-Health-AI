import mongoose from 'mongoose';

const { Schema } = mongoose;
export const USER_STATUSES = ['pending_verification', 'invited', 'active', 'suspended', 'deleting', 'deleted'];

/** A User is a global identity. Access to any organization is granted only through a Membership. */
const schema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  firstName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  phone: { type: String, trim: true, maxlength: 32 },
  sosContactsEnc: { type: String, select: false },
  platformRole: { type: String, enum: ['none', 'super_admin', 'ai_ops_admin'], default: 'none' },
  isPatientAccount: { type: Boolean, default: false },
  status: { type: String, enum: USER_STATUSES, default: 'pending_verification' },
  emailVerifiedAt: Date,
  emailVerificationTokenHash: { type: String, select: false },
  emailVerificationExpires: { type: Date, select: false },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpires: { type: Date, select: false },
  mfa: {
    enabled: { type: Boolean, default: false },
    enabledAt: Date,
    secretEnc: { type: String, select: false },
    pendingSecretEnc: { type: String, select: false },
    lastUsedStep: { type: Number, default: -1 },
    backupCodeHashes: { type: [String], select: false, default: [] },
  },
  failedLoginCount: { type: Number, default: 0 },
  lockUntil: Date,
  lastLoginAt: Date,
  lastLoginIp: String,
  passwordChangedAt: Date,
  tokenVersion: { type: Number, default: 0 }, // bump to invalidate every outstanding access token
  lastActiveOrganizationId: { type: Schema.Types.ObjectId, ref: 'Organization' },
  deletionRequestedAt: Date,
  deletionScheduledAt: Date,
  preferences: {
    locale: { type: String, default: 'en-IN', maxlength: 16 },
    timezone: { type: String, default: 'Asia/Kolkata', maxlength: 64 },
  },
}, { timestamps: true });

schema.index({ platformRole: 1 });
schema.index({ status: 1 });
schema.index({ deletionScheduledAt: 1 }, { sparse: true });
schema.index({ emailVerificationTokenHash: 1 }, { sparse: true });
schema.index({ passwordResetTokenHash: 1 }, { sparse: true });

schema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.passwordHash; delete ret.emailVerificationTokenHash; delete ret.emailVerificationExpires;
    delete ret.passwordResetTokenHash; delete ret.passwordResetExpires;
    if (ret.mfa) { delete ret.mfa.secretEnc; delete ret.mfa.pendingSecretEnc; delete ret.mfa.backupCodeHashes; }
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.models.User || mongoose.model('User', schema);
