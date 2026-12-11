import { randomBytes } from 'node:crypto';
import { getEnv } from '../config/env.js';
import { User } from '../models/index.js';
import { decryptField, encryptField, sha256Hex } from '../utils/crypto.js';
import { badRequest, conflict, unauthorized } from '../utils/httpErrors.js';
import { verifyPassword } from '../utils/password.js';
import { base32Encode, generateSecret, otpauthUrl, verifyTotp } from '../utils/totp.js';
import { recordAudit } from './audit.service.js';

const BACKUP_COUNT = 10;
const newBackupCodes = () => Array.from({ length: BACKUP_COUNT }, () => base32Encode(randomBytes(5)));

/**
 * Verify a TOTP code or a one-time backup code. Both paths are single-use and atomic:
 * the conditional update fails if another request already consumed the same step/code.
 */
export async function verifyMfaCode(userId, code) {
  const u = await User.findById(userId).select('+mfa.secretEnc +mfa.backupCodeHashes');
  if (!u?.mfa?.enabled || !u.mfa.secretEnc) return false;
  const clean = String(code).replace(/[\s-]/g, '');
  if (/^\d{6}$/.test(clean)) {
    const secret = decryptField(u.mfa.secretEnc, getEnv().FIELD_ENCRYPTION_KEY);
    const step = verifyTotp(secret, clean, { lastUsedStep: u.mfa.lastUsedStep });
    if (step === null) return false;
    const res = await User.updateOne({ _id: u._id, 'mfa.lastUsedStep': { $lt: step } }, { $set: { 'mfa.lastUsedStep': step } });
    return res.modifiedCount === 1;
  }
  const hash = sha256Hex(clean.toUpperCase());
  const res = await User.updateOne({ _id: u._id, 'mfa.backupCodeHashes': hash }, { $pull: { 'mfa.backupCodeHashes': hash } });
  return res.modifiedCount === 1;
}

export async function beginMfaSetup(user) {
  if (user.mfa?.enabled) throw conflict('Two-factor authentication is already on', 'MFA_ALREADY_ENABLED');
  const secret = generateSecret();
  await User.updateOne({ _id: user._id }, { $set: { 'mfa.pendingSecretEnc': encryptField(secret, getEnv().FIELD_ENCRYPTION_KEY) } });
  return { secret, otpauthUrl: otpauthUrl({ secret, accountName: user.email }) };
}

export async function enableMfa(user, code, ctx) {
  const u = await User.findById(user._id).select('+mfa.pendingSecretEnc');
  if (u.mfa?.enabled) throw conflict('Two-factor authentication is already on', 'MFA_ALREADY_ENABLED');
  if (!u.mfa?.pendingSecretEnc) throw badRequest('Start setup first', undefined, 'MFA_SETUP_REQUIRED');
  const secret = decryptField(u.mfa.pendingSecretEnc, getEnv().FIELD_ENCRYPTION_KEY);
  const step = verifyTotp(secret, code);
  if (step === null) throw badRequest('That code is not valid. Check your authenticator app and try again.', undefined, 'INVALID_MFA_CODE');
  const backupCodes = newBackupCodes();
  await User.updateOne({ _id: u._id }, {
    $set: {
      'mfa.enabled': true, 'mfa.enabledAt': new Date(), 'mfa.secretEnc': u.mfa.pendingSecretEnc,
      'mfa.lastUsedStep': step, 'mfa.backupCodeHashes': backupCodes.map((c) => sha256Hex(c)),
    },
    $unset: { 'mfa.pendingSecretEnc': '' },
  });
  await recordAudit({ ctx, userId: u._id, action: 'auth.mfa.enabled', category: 'auth', resourceType: 'user', resourceId: u._id });
  return { backupCodes }; // shown once, never retrievable again
}

export async function disableMfa(user, { password, code }, ctx) {
  const u = await User.findById(user._id).select('+passwordHash');
  if (!u.mfa?.enabled) throw badRequest('Two-factor authentication is not on', undefined, 'MFA_NOT_ENABLED');
  if (!(await verifyPassword(password, u.passwordHash)) || !(await verifyMfaCode(u._id, code))) {
    throw unauthorized('Password or code is incorrect', 'INVALID_CREDENTIALS');
  }
  await User.updateOne({ _id: u._id }, {
    $set: { 'mfa.enabled': false, 'mfa.lastUsedStep': -1, 'mfa.backupCodeHashes': [] },
    $unset: { 'mfa.secretEnc': '', 'mfa.pendingSecretEnc': '', 'mfa.enabledAt': '' },
  });
  await recordAudit({ ctx, userId: u._id, action: 'auth.mfa.disabled', category: 'auth', resourceType: 'user', resourceId: u._id });
}
