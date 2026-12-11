import { connectDb, disconnectDb, runInTransaction } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { User } from '../models/index.js';
import { recordAudit } from '../services/audit.service.js';
import { revokeAllForUser } from '../services/session.service.js';
import { checkPasswordPolicy, hashPassword } from '../utils/password.js';

class RecoveryError extends Error {}

async function recover() {
  const { SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD } = getEnv();
  if (!SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
    throw new RecoveryError('Set SUPER_ADMIN_EMAIL and a new SUPER_ADMIN_PASSWORD in backend/.env first.');
  }
  const email = SUPER_ADMIN_EMAIL.toLowerCase();
  const policy = checkPasswordPolicy(SUPER_ADMIN_PASSWORD, { email });
  if (!policy.ok) throw new RecoveryError(policy.problems.join('. '));

  await connectDb();
  const passwordHash = await hashPassword(SUPER_ADMIN_PASSWORD);
  return runInTransaction(async (session) => {
    const query = User.findOne({ email });
    if (session) query.session(session);
    const user = await query;
    const now = new Date();
    if (!user) {
      const adminQuery = User.exists({ platformRole: 'super_admin', status: { $ne: 'deleted' } });
      if (session) adminQuery.session(session);
      if (await adminQuery) throw new RecoveryError('A Super Admin already exists. Set SUPER_ADMIN_EMAIL to that account and retry.');
      const [created] = await User.create([{
        email, firstName: 'Platform', lastName: 'Admin', platformRole: 'super_admin',
        status: 'active', emailVerifiedAt: now, passwordHash, passwordChangedAt: now,
      }], session ? { session } : {});
      await recordAudit({ userId: created._id, action: 'auth.super_admin.bootstrapped', category: 'auth', resourceType: 'user', resourceId: created._id, session });
      return 'Super Admin created';
    }
    if (user.platformRole !== 'super_admin') {
      throw new RecoveryError('That email belongs to a different account type. Check SUPER_ADMIN_EMAIL.');
    }
    if (user.status !== 'active' || user.deletionScheduledAt) {
      throw new RecoveryError('This Super Admin account is inactive. Password recovery preserves its current status.');
    }

    const update = await User.updateOne({
      _id: user._id, platformRole: 'super_admin', status: 'active', deletionScheduledAt: null, tokenVersion: user.tokenVersion,
    }, {
      $set: { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockUntil: null },
      $inc: { tokenVersion: 1 },
      $unset: { passwordResetTokenHash: '', passwordResetExpires: '' },
    }, session ? { session } : {});
    if (update.modifiedCount !== 1) throw new RecoveryError('The account changed during recovery. Check its status and retry.');
    await revokeAllForUser(user._id, { reason: 'super_admin_recovery', session });
    await recordAudit({ userId: user._id, action: 'auth.super_admin.password_recovered', category: 'auth', resourceType: 'user', resourceId: user._id, session });
    return 'Super Admin password reset. Existing sessions revoked';
  });
}

try {
  console.log(`${await recover()}. Open /login and use the configured email and new password.`);
} catch (error) {
  if (error instanceof RecoveryError) console.error(error.message);
  else if (error.code === 11000) console.error('The account was created by another process. Check the email and retry.');
  else console.error(`Super Admin recovery did not complete (${error.name}). Check backend/.env and the MongoDB connection before retrying.`);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
