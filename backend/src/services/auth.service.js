import { RETIRED_DEMO_SLUG } from '../utils/organizationLifecycle.js';
import { randomBytes } from 'node:crypto';
import { getEnv } from '../config/env.js';
import { runInTransaction } from '../config/db.js';
import {
  LoginHistory, Membership, Organization, OrganizationBranch, Patient, Session, User, nextSequence, unscoped,
} from '../models/index.js';
import { portalFor } from '../constants/portals.js';
import { isSystemRole } from '../constants/roles.js';
import { Role } from '../models/index.js';
import { hashToken, randomToken, sha256Hex } from '../utils/crypto.js';
import { badRequest, conflict, forbidden, locked, notFound, unauthorized } from '../utils/httpErrors.js';
import { isLocked, onFailedLogin } from '../utils/lockout.js';
import { checkPasswordPolicy, dummyVerify, hashPassword, needsRehash, verifyPassword } from '../utils/password.js';
import { resolvePermissions } from '../utils/rbac.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';
import * as mail from './mail.service.js';
import { verifyMfaCode } from './mfa.service.js';
import { createSession, deviceIdFrom, revokeAllForUser, revokeByRefreshToken, revokeSession, rotateSession } from './session.service.js';
import { cancelPendingAccountDeletion } from './accountDeletion.service.js';
import { getTokens } from './tokenService.js';
import { listDoctors } from './doctor.service.js';
import { escapeRegex, pageMeta, parsePagination } from '../utils/pagination.js';

const LIVE_ORG = ['trial', 'active'];
const GENERIC_REGISTRATION = { accepted: true, message: 'If this email can be registered, we have sent the next steps to it.' };
const invalidCredentials = () => unauthorized('Email or password is incorrect', 'INVALID_CREDENTIALS');
const canBookAsPatient = (auth) => auth.platformRole === 'none' && (auth.roleKey === 'patient' || (!auth.roleKey && Boolean(auth.user?.isPatientAccount)));

// ---------- helpers ----------
const actionToken = (hours) => {
  const token = randomToken(32);
  return { token, hash: hashToken(token), expires: new Date(Date.now() + hours * 3_600_000) };
};

function slugify(name) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  return base.length >= 3 ? base : `org-${base}`.replace(/-+$/, '').padEnd(3, 'x');
}

async function uniqueSlug(name) {
  const base = slugify(name);
  if (!(await Organization.exists({ slug: base }))) return base;
  for (let i = 0; i < 5; i++) {
    const candidate = `${base}-${randomBytes(2).toString('hex')}`;
    if (!(await Organization.exists({ slug: candidate }))) return candidate;
  }
  return `${base}-${randomBytes(4).toString('hex')}`;
}

export function assertPasswordAllowed(password, email) {
  const r = checkPasswordPolicy(password, { email });
  if (!r.ok) throw badRequest('Choose a stronger password', r.problems.map((message) => ({ location: 'body', field: 'password', message })), 'WEAK_PASSWORD');
}

export const publicUser = (u) => ({
  id: String(u._id), email: u.email, firstName: u.firstName, lastName: u.lastName, phone: u.phone,
  platformRole: u.platformRole, mfaEnabled: Boolean(u.mfa?.enabled), emailVerified: Boolean(u.emailVerifiedAt),
  lastLoginAt: u.lastLoginAt, preferences: u.preferences,
});

/** Active memberships whose organization is live. Cross-tenant by design: it is keyed by the authenticated user. */
export async function activeMemberships(userId) {
  const rows = await unscoped(Membership.find({ userId, status: 'active' }))
    .populate({ path: 'organizationId', select: 'name slug status type timezone settings.branding.primaryColor' }).lean();
  return rows
    .filter((r) => r.organizationId && r.organizationId.slug !== RETIRED_DEMO_SLUG && LIVE_ORG.includes(r.organizationId.status))
    .map((r) => ({
      _id: r._id, organizationId: r.organizationId._id, roleKey: r.roleKey,
      organization: {
        id: String(r.organizationId._id), name: r.organizationId.name, slug: r.organizationId.slug,
        type: r.organizationId.type, timezone: r.organizationId.timezone, status: r.organizationId.status,
        primaryColor: r.organizationId.settings?.branding?.primaryColor,
      },
    }));
}

async function preserveLegacyPatientAccess(user) {
  if (user.platformRole !== 'none' || user.isPatientAccount) return;
  const membership = await unscoped(Membership.findOne({ userId: user._id, roleKey: 'patient', status: 'active' })).lean();
  if (membership && await tenantRepo(Patient, membership.organizationId).findOne({ userId: user._id })) {
    await User.updateOne({ _id: user._id }, { $set: { isPatientAccount: true } });
    user.isPatientAccount = true;
  }
}

const pickMembership = (memberships, preferredOrgId) =>
  memberships.find((m) => preferredOrgId && String(m.organizationId) === String(preferredOrgId)) ?? memberships[0] ?? null;

export async function buildIdentity(user, memberships, active) {
  const roleKey = active?.roleKey ?? null;
  const customRole = active && !isSystemRole(roleKey) ? await tenantRepo(Role, active.organizationId).findOne({ key: roleKey }).lean() : null;
  const permissions = resolvePermissions({ platformRole: user.platformRole, roleKey, customRole });
  return {
    user: publicUser(user),
    activeOrganization: active ? active.organization : null,
    roleKey,
    platformRole: user.platformRole,
    permissions: [...permissions].sort(),
    portal: portalFor({ platformRole: user.platformRole, roleKey, patientAccount: user.isPatientAccount }),
    memberships: memberships.map((m) => ({ organizationId: String(m.organizationId), name: m.organization.name, slug: m.organization.slug, roleKey: m.roleKey })),
  };
}

function signAccess(user, session, active) {
  const claims = { sub: String(user._id), sid: String(session._id), ver: user.tokenVersion };
  if (active) { claims.oid = String(active.organizationId); claims.mid = String(active._id); }
  return getTokens().sign(claims, { use: 'access', ttlSeconds: getEnv().ACCESS_TOKEN_TTL_SECONDS });
}

const recordLogin = (user, outcome, reason, ctx, isNewDevice = false) =>
  LoginHistory.create({ userId: user._id, outcome, reason, ip: ctx.ip, userAgent: ctx.userAgent?.slice(0, 300), deviceId: deviceIdFrom(ctx), isNewDevice }).catch(() => {});

// ---------- registration ----------
export async function registerOrganization(input, ctx) {
  const env = getEnv();
  const email = input.email.toLowerCase();
  assertPasswordAllowed(input.password, email);
  const passwordHash = await hashPassword(input.password); // hashed first so timing does not reveal existing emails

  if (await User.exists({ email })) {
    await mail.sendRegistrationNotice(email);
    await recordAudit({ ctx, action: 'organization.register.duplicate_email', category: 'auth', outcome: 'failure', metadata: { emailHash: sha256Hex(email) } });
    return GENERIC_REGISTRATION;
  }

  const verification = env.REQUIRE_EMAIL_VERIFICATION ? actionToken(24) : null;
  const slug = await uniqueSlug(input.organizationName);
  const { org, user } = await runInTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    const [organization] = await Organization.create([{
      name: input.organizationName, slug, type: input.organizationType, country: input.country, timezone: input.timezone,
      contactEmail: email, status: 'trial', trialEndsAt: new Date(Date.now() + 30 * 86_400_000),
    }], opts);
    const [owner] = await User.create([{
      email, passwordHash, firstName: input.firstName, lastName: input.lastName, phone: input.phone,
      status: verification ? 'pending_verification' : 'active', emailVerifiedAt: verification ? undefined : new Date(),
      emailVerificationTokenHash: verification?.hash, emailVerificationExpires: verification?.expires,
      lastActiveOrganizationId: organization._id, passwordChangedAt: new Date(),
    }], opts);
    const [branch] = await OrganizationBranch.create([{
      organizationId: organization._id, name: 'Main branch', code: 'MAIN', isMain: true, timezone: input.timezone,
    }], opts);
    await Membership.create([{
      organizationId: organization._id, userId: owner._id,
      roleKey: input.ownerType === 'solo_doctor' ? 'clinic_owner_doctor' : 'org_admin',
      status: 'active', branchIds: [branch._id], joinedAt: new Date(),
    }], opts);
    await Organization.updateOne({ _id: organization._id }, { $set: { createdBy: owner._id } }, opts);
    return { org: organization, user: owner };
  });

  if (verification) await mail.sendVerificationEmail(user, verification.token);
  await recordAudit({ ctx, userId: user._id, organizationId: org._id, action: 'organization.registered', category: 'auth', resourceType: 'organization', resourceId: org._id });
  return GENERIC_REGISTRATION;
}

export async function registerPatient(input, ctx) {
  const env = getEnv();
  const email = input.email.toLowerCase();
  assertPasswordAllowed(input.password, email);
  const org = input.organizationSlug
    ? await Organization.findOne({ slug: { $eq: input.organizationSlug, $ne: RETIRED_DEMO_SLUG }, status: { $in: LIVE_ORG } }).select('_id name')
    : null;
  if (input.organizationSlug && !org) throw notFound('We could not find that hospital code', 'ORGANIZATION_NOT_FOUND');
  const passwordHash = await hashPassword(input.password);

  if (await User.exists({ email })) {
    await mail.sendRegistrationNotice(email);
    await recordAudit({ ctx, ...(org ? { organizationId: org._id } : {}), action: 'patient.register.duplicate_email', category: 'auth', outcome: 'failure', metadata: { emailHash: sha256Hex(email) } });
    return GENERIC_REGISTRATION;
  }

  const verification = env.REQUIRE_EMAIL_VERIFICATION ? actionToken(24) : null;
  const user = await runInTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    const [u] = await User.create([{
      email, passwordHash, firstName: input.firstName, lastName: input.lastName, phone: input.phone,
      status: verification ? 'pending_verification' : 'active', emailVerifiedAt: verification ? undefined : new Date(),
      emailVerificationTokenHash: verification?.hash, emailVerificationExpires: verification?.expires,
      ...(org ? { lastActiveOrganizationId: org._id } : {}),
      isPatientAccount: true, passwordChangedAt: new Date(),
    }], opts);
    if (org) {
      await Membership.create([{ organizationId: org._id, userId: u._id, roleKey: 'patient', status: 'active', joinedAt: new Date() }], opts);
      const seq = await nextSequence(org._id, 'patient', { session });
      await Patient.create([{
        organizationId: org._id, userId: u._id, mrn: `P-${String(seq).padStart(6, '0')}`,
        firstName: input.firstName, lastName: input.lastName, dateOfBirth: input.dateOfBirth, gender: input.gender,
        phone: input.phone, email, createdBy: u._id,
      }], opts);
    }
    return u;
  });

  if (verification) await mail.sendVerificationEmail(user, verification.token);
  await recordAudit({
    ctx, userId: user._id, ...(org ? { organizationId: org._id } : {}),
    action: org ? 'patient.registered' : 'patient.standalone_registered',
    category: 'auth', resourceType: 'user', resourceId: user._id,
  });
  return GENERIC_REGISTRATION;
}

export async function joinOrganization(auth, input, ctx) {
  if (!canBookAsPatient(auth)) throw forbidden('Only patient accounts can join a hospital or clinic', 'PATIENT_ACCOUNT_REQUIRED');
  const org = await Organization.findOne({ ...(input.organizationId ? { _id: input.organizationId, type: { $in: ['hospital', 'clinic'] } } : { slug: input.organizationSlug }), status: { $in: LIVE_ORG }, $and: [{ slug: { $ne: RETIRED_DEMO_SLUG } }] }).select('_id');
  if (!org) throw notFound(input.organizationId ? 'This provider is no longer available' : 'We could not find that hospital code', 'ORGANIZATION_NOT_FOUND');

  await runInTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    let membershipQuery = Membership.findOne({ organizationId: org._id, userId: auth.user._id });
    if (session) membershipQuery = membershipQuery.session(session);
    let membership = await membershipQuery;
    if (membership && (membership.status !== 'active' || membership.roleKey !== 'patient')) throw forbidden('Your patient access to this clinic is not available', 'MEMBERSHIP_INACTIVE');
    if (!membership) {
      [membership] = await Membership.create([{
        organizationId: org._id, userId: auth.user._id, roleKey: 'patient', status: 'active', joinedAt: new Date(),
      }], opts);
    }

    let patientQuery = Patient.findOne({ organizationId: org._id, userId: auth.user._id });
    if (session) patientQuery = patientQuery.session(session);
    const patient = await patientQuery;
    if (!patient) {
      const seq = await nextSequence(org._id, 'patient', { session });
      await Patient.create([{
        organizationId: org._id, userId: auth.user._id, mrn: `P-${String(seq).padStart(6, '0')}`,
        firstName: auth.user.firstName, lastName: auth.user.lastName, dateOfBirth: input.dateOfBirth,
        gender: input.gender, phone: auth.user.phone, email: auth.user.email, createdBy: auth.user._id,
      }], opts);
    }

    const sessionUpdate = await Session.updateOne({
      _id: auth.sessionId, userId: auth.user._id, organizationId: auth.organizationId ?? null, revokedAt: null, expiresAt: { $gt: new Date() },
    }, { $set: { organizationId: org._id } }, opts);
    if (sessionUpdate.matchedCount !== 1) throw unauthorized('Your session has ended. Please sign in again.', 'SESSION_REVOKED');
    await User.updateOne({ _id: auth.user._id }, { $set: { lastActiveOrganizationId: org._id } }, opts);
  });

  const memberships = await activeMemberships(auth.user._id);
  const active = memberships.find((m) => String(m.organizationId) === String(org._id));
  if (!active) throw forbidden('Your access to this clinic could not be activated', 'MEMBERSHIP_INACTIVE');
  await recordAudit({
    ctx, userId: auth.user._id, organizationId: org._id,
    action: input.organizationId ? 'patient.booking_context_selected' : 'patient.joined_organization', category: 'auth', resourceType: 'organization', resourceId: org._id, ...(input.organizationId && { metadata: { directoryConsent: true } }),
  });
  return {
    accessToken: signAccess(auth.user, { _id: auth.sessionId }, active),
    expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS,
    ...(await buildIdentity(auth.user, memberships, active)),
  };
}

/** Only directory-safe organization fields cross tenant boundaries. Doctor service reads remain tenant-scoped. */
export async function listBookingOrganizations(auth, query = {}) {
  if (!canBookAsPatient(auth)) throw forbidden('Only patient accounts can browse booking organizations', 'PATIENT_ACCOUNT_REQUIRED');
  const paging = parsePagination(query, { defaultLimit: 12, maxLimit: 24 });
  const filter = { slug: { $ne: RETIRED_DEMO_SLUG }, status: { $in: LIVE_ORG }, type: query.type || { $in: ['hospital', 'clinic'] } };
  if (query.search) {
    const term = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = ['name', 'address.city', 'address.state', 'address.postalCode', 'address.line1', 'address.line2'].map(field => ({ [field]: term }));
  }
  if (query.city) filter['address.city'] = new RegExp(escapeRegex(query.city), 'i');
  const [organizations, total] = await Promise.all([
    Organization.find(filter).select('name slug type timezone address country').sort({ name: 1, _id: 1 }).skip(paging.skip).limit(paging.limit).lean(),
    Organization.countDocuments(filter),
  ]);
  const items = await Promise.all(organizations.map(async (org) => {
    // These are configured visit options, not guaranteed current slot availability.
    const doctors = await listDoctors({ organizationId: String(org._id) }, { forBooking: true });
    const address = Object.fromEntries(['line1', 'line2', 'city', 'state', 'postalCode'].filter(k => org.address?.[k]).map(k => [k, org.address[k]]));
    return {
      id: String(org._id), name: org.name, slug: org.slug, type: org.type, timezone: org.timezone, country: org.country,
      address, city: address.city, state: address.state,
      specialties: [...new Set(doctors.map(d => d.specialty).filter(Boolean))].sort(),
      consultationModes: [...new Set(doctors.flatMap(d => d.consultationModes || []))],
      bookableDoctorCount: doctors.length,
    };
  }));
  return { items, meta: pageMeta(paging, total) };
}

/** Explicit patient choice, not a clinic code. Reuse the existing isolated patient-registration/session flow. */
export async function selectBookingOrganization(auth, input, ctx) {
  if (input.consent !== true) throw badRequest('Confirm the selected clinic before continuing');
  return joinOrganization(auth, { organizationId: input.organizationId, gender: 'unknown' }, ctx);
}

// ---------- login ----------
export async function login({ email, password }, ctx) {
  const env = getEnv();
  const normalized = email.toLowerCase();
  const user = await User.findOne({ email: normalized }).select('+passwordHash');
  if (!user) {
    await dummyVerify(password);
    await recordAudit({ ctx, action: 'auth.login.failure', category: 'auth', outcome: 'failure', metadata: { emailHash: sha256Hex(normalized), reason: 'unknown_user' } });
    throw invalidCredentials();
  }
  if (isLocked(user)) {
    await recordLogin(user, 'locked', 'account_locked', ctx);
    throw locked('Too many failed attempts. Try again later or reset your password.');
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    await User.updateOne({ _id: user._id }, { $set: onFailedLogin(user, { maxAttempts: env.MAX_FAILED_LOGINS, lockMinutes: env.LOCKOUT_MINUTES }) });
    await recordLogin(user, 'failure', 'bad_password', ctx);
    await recordAudit({ ctx, userId: user._id, action: 'auth.login.failure', category: 'auth', outcome: 'failure', metadata: { reason: 'bad_password' } });
    throw invalidCredentials();
  }
  // Credentials are correct: status problems can now be reported without leaking account existence.
  if (user.status === 'deleting' || user.status === 'deleted') throw invalidCredentials();
  if (user.status === 'suspended') throw forbidden('This account has been suspended. Contact your administrator.', 'ACCOUNT_SUSPENDED');
  if (user.status === 'invited') throw invalidCredentials();
  if (user.status === 'pending_verification' && env.REQUIRE_EMAIL_VERIFICATION) throw forbidden('Verify your email address to sign in. Check your inbox for the link.', 'EMAIL_NOT_VERIFIED');

  if (needsRehash(user.passwordHash)) {
    await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password) } });
  }
  if (user.mfa?.enabled) {
    await recordLogin(user, 'mfa_required', undefined, ctx);
    const mfaToken = getTokens().sign({ sub: String(user._id) }, { use: 'mfa', ttlSeconds: 300 });
    return { mfaRequired: true, mfaToken };
  }
  return finalizeLogin(user, ctx);
}

export async function completeMfaLogin({ mfaToken, code }, ctx) {
  let claims;
  try { claims = getTokens().verify(mfaToken, { use: 'mfa' }); } catch { throw unauthorized('Your sign-in expired. Start again.', 'MFA_TOKEN_INVALID'); }
  const user = await User.findById(claims.sub);
  if (!user || ['suspended', 'deleting', 'deleted'].includes(user.status)) throw unauthorized('Your sign-in expired. Start again.', 'MFA_TOKEN_INVALID');
  if (isLocked(user)) throw locked('Too many failed attempts. Try again later.');
  if (!(await verifyMfaCode(user._id, code))) {
    await User.updateOne({ _id: user._id }, { $set: onFailedLogin(user, { maxAttempts: getEnv().MAX_FAILED_LOGINS, lockMinutes: getEnv().LOCKOUT_MINUTES }) });
    await recordLogin(user, 'failure', 'bad_mfa_code', ctx);
    await recordAudit({ ctx, userId: user._id, action: 'auth.mfa.failure', category: 'auth', outcome: 'failure' });
    throw unauthorized('That code is not valid', 'INVALID_MFA_CODE');
  }
  return finalizeLogin(user, ctx);
}

async function finalizeLogin(user, ctx) {
  const accountReactivated = await cancelPendingAccountDeletion(user, ctx);
  await preserveLegacyPatientAccess(user);
  const memberships = await activeMemberships(user._id);
  const isPlatform = user.platformRole !== 'none';
  if (!isPlatform && memberships.length === 0 && !user.isPatientAccount) throw forbidden('You do not have access to an active organization.', 'NO_ACTIVE_MEMBERSHIP');
  const active = isPlatform ? null : pickMembership(memberships, user.lastActiveOrganizationId);

  const { session, refreshToken } = await createSession({ user, organizationId: active?.organizationId, ctx });
  const priorSuccess = await LoginHistory.exists({ userId: user._id, outcome: 'success' });
  const knownDevice = await LoginHistory.exists({ userId: user._id, outcome: 'success', deviceId: session.deviceId });
  const isNewDevice = !knownDevice;
  await recordLogin(user, 'success', undefined, ctx, isNewDevice);
  await User.updateOne({ _id: user._id }, {
    $set: { lastLoginAt: new Date(), lastLoginIp: ctx.ip, failedLoginCount: 0, lockUntil: null, ...(active ? { lastActiveOrganizationId: active.organizationId } : {}) },
  });
  if (isNewDevice && priorSuccess) mail.sendNewDeviceAlert(user, ctx);
  await recordAudit({ ctx, userId: user._id, organizationId: active?.organizationId, action: 'auth.login.success', category: 'auth', resourceType: 'session', resourceId: session._id, metadata: { newDevice: isNewDevice } });

  return {
    refreshToken, accessToken: signAccess(user, session, active), expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS,
    ...(accountReactivated ? { accountReactivated: true } : {}),
    ...(await buildIdentity(user, memberships, active)),
  };
}

// ---------- session lifecycle ----------
export async function refresh(refreshToken, ctx) {
  const { session, refreshToken: next } = await rotateSession(refreshToken, ctx);
  const user = await User.findById(session.userId);
  if (!user || user.status === 'suspended' || user.deletionScheduledAt || ['deleting', 'deleted'].includes(user.status)) {
    await revokeSession(session._id, 'user_unavailable');
    throw unauthorized('Your session has ended', 'SESSION_REVOKED');
  }
  await preserveLegacyPatientAccess(user);
  const memberships = await activeMemberships(user._id);
  const isPlatform = user.platformRole !== 'none';
  const active = isPlatform ? null : pickMembership(memberships, session.organizationId);
  if (!isPlatform && !active && !user.isPatientAccount) {
    await revokeSession(session._id, 'no_membership');
    throw forbidden('You do not have access to an active organization.', 'NO_ACTIVE_MEMBERSHIP');
  }
  if (String(active?.organizationId ?? '') !== String(session.organizationId ?? '')) {
    await Session.updateOne({ _id: session._id }, { $set: { organizationId: active?.organizationId ?? null } });
  }
  return { refreshToken: next, accessToken: signAccess(user, session, active), expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS, ...(await buildIdentity(user, memberships, active)) };
}

export const logout = async (refreshToken, ctx, userId) => {
  if (refreshToken) await revokeByRefreshToken(refreshToken, 'logout');
  if (userId) await recordAudit({ ctx, userId, action: 'auth.logout', category: 'auth' });
};

export async function me(auth) {
  const memberships = await activeMemberships(auth.user._id);
  const active = auth.membershipId ? memberships.find((m) => String(m._id) === auth.membershipId) ?? null : null;
  return buildIdentity(auth.user, memberships, active);
}

export async function switchOrganization(auth, organizationId, ctx) {
  if (auth.platformRole !== 'none') throw forbidden('Platform accounts do not belong to organizations', 'PLATFORM_ACCOUNT');
  const memberships = await activeMemberships(auth.user._id);
  const target = memberships.find((m) => String(m.organizationId) === String(organizationId));
  if (!target) throw forbidden('You do not have access to that organization', 'MEMBERSHIP_NOT_FOUND');
  await Session.updateOne({ _id: auth.sessionId, userId: auth.user._id }, { $set: { organizationId: target.organizationId } });
  await User.updateOne({ _id: auth.user._id }, { $set: { lastActiveOrganizationId: target.organizationId } });
  await recordAudit({ ctx, userId: auth.userId, organizationId: target.organizationId, action: 'auth.organization.switched', category: 'auth', resourceType: 'organization', resourceId: target.organizationId });
  return { accessToken: signAccess(auth.user, { _id: auth.sessionId }, target), expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS, ...(await buildIdentity(auth.user, memberships, target)) };
}

// ---------- email verification & password flows ----------
export async function verifyEmail(token, ctx) {
  const user = await User.findOne({ emailVerificationTokenHash: hashToken(token), emailVerificationExpires: { $gt: new Date() } }).select('+emailVerificationTokenHash');
  if (!user) throw badRequest('This verification link is invalid or has expired', undefined, 'INVALID_OR_EXPIRED_TOKEN');
  await User.updateOne({ _id: user._id }, {
    $set: { emailVerifiedAt: new Date(), ...(user.status === 'pending_verification' ? { status: 'active' } : {}) },
    $unset: { emailVerificationTokenHash: '', emailVerificationExpires: '' },
  });
  await recordAudit({ ctx, userId: user._id, action: 'auth.email.verified', category: 'auth', resourceType: 'user', resourceId: user._id });
}

export async function resendVerification(email) {
  const user = await User.findOne({
    email: email.toLowerCase(), deletionScheduledAt: { $exists: false },
    $or: [{ status: 'pending_verification' }, { status: 'active', emailVerifiedAt: null }],
  });
  if (!user) return;
  const t = actionToken(24);
  await User.updateOne({ _id: user._id }, { $set: { emailVerificationTokenHash: t.hash, emailVerificationExpires: t.expires } });
  await mail.sendVerificationEmail(user, t.token);
}

export async function forgotPassword(email, ctx) {
  const user = await User.findOne({ email: email.toLowerCase(), status: { $in: ['active', 'pending_verification'] } });
  if (!user) return;
  const t = actionToken(1);
  await User.updateOne({ _id: user._id }, { $set: { passwordResetTokenHash: t.hash, passwordResetExpires: t.expires } });
  await mail.sendPasswordReset(user, t.token);
  await recordAudit({ ctx, userId: user._id, action: 'auth.password.reset_requested', category: 'auth' });
}

/** Serves both "reset password" and "accept invitation": an invited user proves email ownership by using the link. */
export async function resetPassword({ token, password }, ctx) {
  const user = await User.findOne({ passwordResetTokenHash: hashToken(token), passwordResetExpires: { $gt: new Date() } }).select('+passwordResetTokenHash');
  if (!user) throw badRequest('This link is invalid or has expired', undefined, 'INVALID_OR_EXPIRED_TOKEN');
  assertPasswordAllowed(password, user.email);
  const wasInvited = user.status === 'invited';
  await User.updateOne({ _id: user._id }, {
    $set: {
      passwordHash: await hashPassword(password), passwordChangedAt: new Date(), failedLoginCount: 0, lockUntil: null,
      ...(user.status === 'invited' || user.status === 'pending_verification' ? { status: 'active', emailVerifiedAt: user.emailVerifiedAt ?? new Date() } : {}),
    },
    $inc: { tokenVersion: 1 },
    $unset: { passwordResetTokenHash: '', passwordResetExpires: '' },
  });
  await revokeAllForUser(user._id, { reason: 'password_reset' });
  await recordAudit({ ctx, userId: user._id, action: wasInvited ? 'auth.invite.accepted' : 'auth.password.reset', category: 'auth', resourceType: 'user', resourceId: user._id });
}

export async function changePassword(auth, { currentPassword, newPassword }, ctx) {
  const user = await User.findById(auth.userId).select('+passwordHash');
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw unauthorized('Your current password is incorrect', 'INVALID_CREDENTIALS');
  assertPasswordAllowed(newPassword, user.email);
  const updated = await User.findOneAndUpdate({ _id: user._id }, {
    $set: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() }, $inc: { tokenVersion: 1 },
  }, { new: true });
  await revokeAllForUser(user._id, { exceptSessionId: auth.sessionId, reason: 'password_changed' });
  await recordAudit({ ctx, auth, action: 'auth.password.changed', category: 'auth', resourceType: 'user', resourceId: user._id });
  const memberships = await activeMemberships(user._id);
  const active = auth.membershipId ? memberships.find((m) => String(m._id) === auth.membershipId) ?? null : null;
  return { accessToken: signAccess(updated, { _id: auth.sessionId }, active), expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS };
}

export async function updateProfile(auth, input, ctx) {
  const user = await User.findById(auth.userId).select('+passwordHash');
  if (!user) throw unauthorized();
  const email = input.email.toLowerCase();
  const emailChanged = email !== user.email;
  const changedFields = [
    ...(input.firstName !== user.firstName ? ['firstName'] : []),
    ...(input.lastName !== user.lastName ? ['lastName'] : []),
    ...(emailChanged ? ['email'] : []),
  ];
  if (!changedFields.length) return { user: publicUser(user), emailVerificationSent: false };

  if (emailChanged) {
    if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw unauthorized('Your current password is incorrect', 'INVALID_CREDENTIALS');
    }
    if (await User.exists({ email })) throw conflict('That email address is already in use', 'EMAIL_TAKEN');
  }

  const verification = emailChanged ? actionToken(24) : null;
  const update = {
    $set: { firstName: input.firstName, lastName: input.lastName, email },
  };
  if (verification) {
    update.$set.emailVerificationTokenHash = verification.hash;
    update.$set.emailVerificationExpires = verification.expires;
    update.$unset = { emailVerifiedAt: '' };
    update.$inc = { tokenVersion: 1 };
  }

  let updated;
  try {
    updated = await User.findOneAndUpdate({ _id: user._id }, update, { new: true, runValidators: true });
  } catch (error) {
    if (error.code === 11000) throw conflict('That email address is already in use', 'EMAIL_TAKEN');
    throw error;
  }
  if (!updated) throw unauthorized();

  if (emailChanged) {
    await revokeAllForUser(user._id, { exceptSessionId: auth.sessionId, reason: 'email_changed' });
    const memberships = await activeMemberships(user._id);
    const active = auth.membershipId ? memberships.find((m) => String(m._id) === auth.membershipId) ?? null : null;
    const emailVerificationSent = await mail.sendEmailChangeVerification(updated, verification.token);
    await recordAudit({
      ctx, auth, action: 'auth.email.changed', category: 'auth', resourceType: 'user',
      resourceId: user._id, metadata: { fields: changedFields },
    });
    return {
      user: publicUser(updated), emailVerificationSent,
      accessToken: signAccess(updated, { _id: auth.sessionId }, active), expiresIn: getEnv().ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  await recordAudit({
    ctx, auth, action: 'auth.profile.updated', category: 'auth', resourceType: 'user',
    resourceId: user._id, metadata: { fields: changedFields },
  });
  return { user: publicUser(updated), emailVerificationSent: false };
}

export const loginHistory = (userId, limit = 20) =>
  LoginHistory.find({ userId }).sort({ createdAt: -1 }).limit(limit).select('outcome reason ip userAgent isNewDevice createdAt').lean();
