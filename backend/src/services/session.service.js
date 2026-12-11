import { getEnv } from '../config/env.js';
import { Session } from '../models/index.js';
import { hashToken, randomToken, sha256Hex } from '../utils/crypto.js';
import { unauthorized } from '../utils/httpErrors.js';
import { isValidId } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';

const RACE_GRACE_MS = 10_000;
export const deviceIdFrom = (ctx) => sha256Hex(ctx.userAgent || 'unknown').slice(0, 16);

export async function createSession({ user, organizationId, ctx }) {
  const refreshToken = randomToken(48);
  const session = await Session.create({
    userId: user._id,
    organizationId: organizationId ?? null,
    refreshTokenHash: hashToken(refreshToken),
    userAgent: ctx.userAgent?.slice(0, 300),
    ip: ctx.ip,
    deviceId: deviceIdFrom(ctx),
    lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + getEnv().REFRESH_TOKEN_TTL_DAYS * 86_400_000),
  });
  return { session, refreshToken };
}

/**
 * Rotate a refresh token. Each token works once. Presenting an already-rotated token
 * (theft signal) revokes the whole session, except inside a short grace window that covers
 * two browser tabs refreshing at the same instant.
 */
export async function rotateSession(refreshToken, ctx) {
  const invalid = () => unauthorized('Your session has expired. Please sign in again.', 'INVALID_REFRESH_TOKEN');
  if (typeof refreshToken !== 'string' || refreshToken.length < 20 || refreshToken.length > 200) throw invalid();
  const h = hashToken(refreshToken);

  const session = await Session.findOne({ refreshTokenHash: h });
  if (!session) {
    const reused = await Session.findOne({ previousRefreshTokenHash: h });
    if (reused && !reused.revokedAt) {
      if (reused.rotatedAt && Date.now() - reused.rotatedAt.getTime() < RACE_GRACE_MS) {
        throw unauthorized('Session was just refreshed. Retry.', 'REFRESH_RACE');
      }
      await revokeSession(reused._id, 'refresh_token_reuse');
      await recordAudit({ ctx, userId: reused.userId, organizationId: reused.organizationId, action: 'auth.refresh.reuse_detected', category: 'auth', outcome: 'failure', resourceType: 'session', resourceId: reused._id });
    }
    throw invalid();
  }
  if (session.revokedAt || session.expiresAt <= new Date()) throw invalid();

  const next = randomToken(48);
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, refreshTokenHash: h, revokedAt: null },
    { $set: { previousRefreshTokenHash: h, refreshTokenHash: hashToken(next), rotatedAt: new Date(), lastUsedAt: new Date(), ip: ctx.ip } },
    { new: true },
  );
  if (!updated) throw unauthorized('Session was just refreshed. Retry.', 'REFRESH_RACE');
  return { session: updated, refreshToken: next };
}

export const revokeSession = (sessionId, reason) =>
  Session.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } });

export const revokeByRefreshToken = (refreshToken, reason = 'logout') =>
  Session.updateOne({ refreshTokenHash: hashToken(refreshToken), revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: reason } });

export const revokeAllForUser = (userId, { exceptSessionId, reason = 'revoked_all', session } = {}) =>
  Session.updateMany(
    { userId, revokedAt: null, ...(exceptSessionId ? { _id: { $ne: exceptSessionId } } : {}) },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
    session ? { session } : {},
  );

export const listSessions = (userId) =>
  Session.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ lastUsedAt: -1 }).select('userAgent ip deviceId lastUsedAt createdAt organizationId').lean();

/** Users can only revoke their own sessions: the filter includes userId. */
export async function revokeOwnSession(userId, sessionId) {
  if (!isValidId(sessionId)) return false;
  const res = await Session.updateOne({ _id: sessionId, userId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'user_revoked' } });
  return res.modifiedCount === 1;
}
