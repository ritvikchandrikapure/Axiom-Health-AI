import { randomBytes } from 'node:crypto';
import { ORG_ADMIN_ROLE_KEYS } from '../constants/roles.js';
import { runInTransaction } from '../config/db.js';
import { logger } from '../config/logger.js';
import { DoctorProfile, LoginHistory, Membership, NotificationReceipt, NotificationPreference, TransportRequest, SafetyCheck, SosSession, ServiceFeedback, Session, User, unscoped } from '../models/index.js';
import { conflict, forbidden, unauthorized } from '../utils/httpErrors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { recordAudit } from './audit.service.js';
import { revokeAllForUser } from './session.service.js';

const GRACE_PERIOD_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const inSession = (query, session) => (session ? query.session(session) : query);

async function organizationIdsForUser(userId) {
  return unscoped(Membership.distinct('organizationId', { userId }));
}

async function recordDeletionAudit(userId, organizationIds, action, ctx) {
  const targets = organizationIds.length ? organizationIds : [null];
  await Promise.all(targets.map((organizationId) => recordAudit({
    ctx, userId, organizationId, action, category: 'auth', resourceType: 'user', resourceId: userId,
  })));
}

export async function requestAccountDeletion(auth, { password }, ctx) {
  const user = await User.findById(auth.userId).select('+passwordHash');
  if (!user || ['suspended', 'deleting', 'deleted'].includes(user.status)) {
    throw forbidden('This account cannot be deactivated', 'ACCOUNT_UNAVAILABLE');
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized('Your password is incorrect', 'INVALID_CREDENTIALS');
  }
  if (user.deletionScheduledAt) throw conflict('Account deletion is already scheduled', 'ACCOUNT_DELETION_PENDING');

  const memberships = await unscoped(Membership.find({ userId: user._id, status: 'active' })).select('roleKey organizationId').lean();
  const eligible = user.isPatientAccount || memberships.some(({ roleKey }) => roleKey === 'patient' || roleKey === 'doctor' || roleKey === 'clinic_owner_doctor');
  if (!eligible) throw forbidden('Only patient and doctor accounts can be deactivated here', 'ACCOUNT_DELETION_NOT_ALLOWED');

  for (const membership of memberships.filter(({ roleKey }) => roleKey === 'clinic_owner_doctor')) {
    const activeAdmins = await unscoped(Membership.countDocuments({
      organizationId: membership.organizationId, roleKey: { $in: ORG_ADMIN_ROLE_KEYS }, status: 'active',
    }));
    if (activeAdmins <= 1) {
      throw conflict('Transfer clinic administration to another active admin before deactivating this account', 'LAST_ORG_ADMIN');
    }
  }

  const requestedAt = new Date();
  const scheduledAt = new Date(requestedAt.getTime() + GRACE_PERIOD_DAYS * DAY_MS);
  const organizationIds = await organizationIdsForUser(user._id);

  await runInTransaction(async (session) => {
    const options = session ? { session } : undefined;
    const update = await User.updateOne({
      _id: user._id, status: { $in: ['active', 'pending_verification'] }, deletionScheduledAt: { $exists: false },
    }, {
      $set: { deletionRequestedAt: requestedAt, deletionScheduledAt: scheduledAt },
      $unset: {
        passwordResetTokenHash: '', passwordResetExpires: '', emailVerificationTokenHash: '',
        emailVerificationExpires: '', 'mfa.pendingSecretEnc': '',
      },
      $inc: { tokenVersion: 1 },
    }, options);
    if (update.modifiedCount !== 1) throw conflict('Account deletion could not be scheduled', 'ACCOUNT_DELETION_CONFLICT');

    await inSession(unscoped(Membership.updateMany(
      { userId: user._id, status: 'active' },
      { $set: { status: 'suspended', accountDeletionSuspendedAt: requestedAt } },
    )), session);
    await inSession(unscoped(DoctorProfile.updateMany(
      { userId: user._id, acceptingAppointments: true },
      { $set: { acceptingAppointments: false, accountDeletionDisabledAt: requestedAt } },
    )), session);
  });

  await revokeAllForUser(user._id, { reason: 'account_deletion_requested' });
  await recordDeletionAudit(user._id, organizationIds, 'account.deletion_requested', ctx);
  return { deletionScheduledAt: scheduledAt };
}

export async function cancelPendingAccountDeletion(user, ctx) {
  if (!user.deletionScheduledAt) return false;
  const now = new Date();
  if (user.deletionScheduledAt <= now || ['deleting', 'deleted'].includes(user.status)) {
    throw forbidden('The 30-day deletion period has ended', 'ACCOUNT_DELETION_EXPIRED');
  }

  const organizationIds = await organizationIdsForUser(user._id);
  const cancelled = await runInTransaction(async (session) => {
    const options = session ? { session } : undefined;
    const update = await User.updateOne({
      _id: user._id,
      status: { $in: ['active', 'pending_verification'] },
      deletionScheduledAt: { $gt: now },
    }, {
      $unset: { deletionRequestedAt: '', deletionScheduledAt: '' },
    }, options);
    if (update.modifiedCount !== 1) {
      const current = await inSession(User.findById(user._id).select('status deletionScheduledAt'), session);
      if (!current?.deletionScheduledAt && ['active', 'pending_verification'].includes(current?.status)) return false;
      throw forbidden('The 30-day deletion period has ended', 'ACCOUNT_DELETION_EXPIRED');
    }

    await inSession(unscoped(Membership.updateMany(
      { userId: user._id, status: 'suspended', accountDeletionSuspendedAt: user.deletionRequestedAt },
      { $set: { status: 'active' }, $unset: { accountDeletionSuspendedAt: '' } },
    )), session);
    await inSession(unscoped(DoctorProfile.updateMany(
      { userId: user._id, accountDeletionDisabledAt: user.deletionRequestedAt },
      { $set: { acceptingAppointments: true }, $unset: { accountDeletionDisabledAt: '' } },
    )), session);
    return true;
  });

  if (cancelled) await recordDeletionAudit(user._id, organizationIds, 'account.deletion_cancelled', ctx);
  return cancelled;
}

export async function purgeExpiredAccountDeletions(now = new Date()) {
  const due = await User.find({ deletionScheduledAt: { $lte: now }, status: { $ne: 'deleted' } }).select('_id').lean();
  let purged = 0;
  let failed = 0;

  for (const { _id: userId } of due) {
    try {
      const organizationIds = await organizationIdsForUser(userId);
      const completed = await runInTransaction(async (session) => {
        const options = session ? { session } : undefined;
        const claim = await User.updateOne({
          _id: userId, deletionScheduledAt: { $lte: now }, status: { $ne: 'deleted' },
        }, { $set: { status: 'deleting' } }, options);
        if (claim.matchedCount !== 1) return false;

        await Session.deleteMany({ userId }, options);
        await SosSession.deleteOne({ _id: userId }, options);
        await LoginHistory.deleteMany({ userId }, options);
        await inSession(unscoped(Membership.updateMany(
          { userId },
          { $set: { status: 'suspended' }, $unset: { accountDeletionSuspendedAt: '' } },
        )), session);
        await inSession(unscoped(DoctorProfile.deleteMany({ userId })), session);
        // Account-wide purge of optional nonclinical service feedback, not medical records.
        await inSession(unscoped(ServiceFeedback.deleteMany({ submittedBy: userId })), session);
        await inSession(unscoped(NotificationReceipt.deleteMany({ userId })), session);
        await inSession(unscoped(NotificationPreference.deleteMany({ userId })), session);
        await inSession(unscoped(TransportRequest.deleteMany({ ownerUserId: userId })), session);
        await inSession(unscoped(SafetyCheck.deleteMany({ $or: [{ ownerUserId: userId }, { recipientUserId: userId }] })), session);

        const passwordHash = await hashPassword(randomBytes(64).toString('base64url'));
        const finalize = await User.updateOne({ _id: userId, status: 'deleting' }, {
          $set: {
            email: `deleted-${userId}@deleted.invalid`,
            firstName: 'Deleted',
            lastName: 'Account',
            passwordHash,
            status: 'deleted',
            mfa: { enabled: false, lastUsedStep: -1, backupCodeHashes: [] },
            preferences: { locale: 'en-IN', timezone: 'Asia/Kolkata' },
            failedLoginCount: 0,
          },
          $unset: {
            phone: '', sosContactsEnc: '', emailVerifiedAt: '', lastLoginAt: '', lastLoginIp: '', lockUntil: '',
            passwordChangedAt: '', lastActiveOrganizationId: '', passwordResetTokenHash: '',
            passwordResetExpires: '', emailVerificationTokenHash: '', emailVerificationExpires: '',
            deletionRequestedAt: '', deletionScheduledAt: '',
          },
          $inc: { tokenVersion: 1 },
        }, options);
        if (finalize.modifiedCount !== 1) throw new Error('Account deletion finalization did not update its user');
        return true;
      });

      if (completed) {
        await recordDeletionAudit(userId, organizationIds, 'account.deletion_completed', undefined);
        logger.info('account_deletion_completed', { userId: String(userId) });
        purged++;
      }
    } catch (error) {
      logger.error('account_deletion_failed', { userId: String(userId), error: error.message });
      failed++;
    }
  }

  return { purged, failed };
}
