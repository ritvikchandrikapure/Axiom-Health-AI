import { RETIRED_DEMO_SLUG } from '../utils/organizationLifecycle.js';
import { getEnv } from '../config/env.js';
import { Membership, Organization, Role, Session, User } from '../models/index.js';
import { isSystemRole } from '../constants/roles.js';
import { forbidden, unauthorized } from '../utils/httpErrors.js';
import { resolvePermissions } from '../utils/rbac.js';
import { isValidId, tenantRepo } from '../utils/tenantScope.js';
import { getTokens } from '../services/tokenService.js';

const LIVE_ORG = ['trial', 'active'];

/**
 * Turns a signed access token into an auth context and RE-VALIDATES everything against the database:
 * session, user status, token version, membership, organization status, role.
 * The organization id comes only from the signed token and is confirmed by an active Membership;
 * no client-supplied tenant id (header, body, query) is ever read.
 * Shared by the HTTP middleware below and the Socket.IO handshake, so both enforce identical rules.
 */
export async function buildAuthContext(token) {
  let claims;
  try {
    claims = getTokens().verify(token, { use: 'access' });
  } catch (e) {
    throw e.code === 'expired' ? unauthorized('Your session has expired', 'TOKEN_EXPIRED') : unauthorized('Invalid access token', 'INVALID_TOKEN');
  }
  return validateSessionClaims(claims);
}

/** Internal only: revalidate the server-owned claims of an already authenticated socket. */
export async function validateSessionClaims(claims) {
  if (!isValidId(claims.sub) || !isValidId(claims.sid)) throw unauthorized('Invalid access token', 'INVALID_TOKEN');

  const [session, user] = await Promise.all([
    Session.findOne({ _id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { $gt: new Date() } }).lean(),
    User.findById(claims.sub),
  ]);
  if (!session || !user) throw unauthorized('Your session has ended. Please sign in again.', 'SESSION_REVOKED');
  if (user.deletionScheduledAt || user.status === 'deleting' || user.status === 'deleted') {
    throw forbidden('This account is deactivated. Sign in within 30 days to cancel its deletion.', 'ACCOUNT_DELETION_PENDING');
  }
  if (user.status === 'suspended') throw forbidden('This account has been suspended', 'ACCOUNT_SUSPENDED');
  const verified = user.status === 'active' || (user.status === 'pending_verification' && !getEnv().REQUIRE_EMAIL_VERIFICATION);
  if (!verified) throw forbidden('Verify your email address to continue', 'EMAIL_NOT_VERIFIED');
  if (user.tokenVersion !== claims.ver) throw unauthorized('Your session has expired', 'TOKEN_EXPIRED');

  if (String(session.organizationId || '') !== String(claims.oid || '')) throw unauthorized('Organization context changed. Please refresh.', 'TOKEN_EXPIRED');

  let membership = null;
  let organization = null;
  let customRole = null;
  if (claims.oid) {
    if (!isValidId(claims.oid) || !isValidId(claims.mid)) throw unauthorized('Invalid access token', 'INVALID_TOKEN');
    membership = await Membership.findOne({ _id: claims.mid, organizationId: claims.oid, userId: user._id, status: 'active' }).lean();
    if (!membership) throw forbidden('Your access to this organization has ended', 'MEMBERSHIP_INACTIVE');
    organization = await Organization.findById(claims.oid).select('name slug status type timezone').lean();
    if (!organization || organization.slug === RETIRED_DEMO_SLUG || !LIVE_ORG.includes(organization.status)) throw forbidden('This organization is not active', 'ORGANIZATION_SUSPENDED');
    if (!isSystemRole(membership.roleKey)) customRole = await tenantRepo(Role, claims.oid).findOne({ key: membership.roleKey }).lean();
  }

  return {
    userId: String(user._id),
    sessionId: String(session._id),
    platformRole: user.platformRole,
    organizationId: membership ? String(membership.organizationId) : null,
    membershipId: membership ? String(membership._id) : null,
    roleKey: membership?.roleKey ?? null,
    permissions: resolvePermissions({ platformRole: user.platformRole, roleKey: membership?.roleKey ?? null, customRole }),
    user,
    organization,
  };
}

/** Establishes req.auth from the Authorization header. */
export async function authenticate(req, _res, next) {
  try {
    const match = /^Bearer (.+)$/i.exec(req.get('authorization') || '');
    if (!match) throw unauthorized();
    req.auth = await buildAuthContext(match[1]);
    return next();
  } catch (err) {
    return next(err);
  }
}
