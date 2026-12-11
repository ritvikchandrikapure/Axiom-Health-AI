import mongoose from 'mongoose';
import { ORG_ADMIN_ROLE_KEYS } from '../constants/roles.js';
import { runInTransaction } from '../config/db.js';
import { Membership, User } from '../models/index.js';
import { hashToken, randomToken } from '../utils/crypto.js';
import { conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { pageMeta, escapeRegex, parsePagination } from '../utils/pagination.js';
import { hashPassword } from '../utils/password.js';
import { canAssignRole } from '../utils/rbac.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';
import * as mail from './mail.service.js';
import { resolveRole } from './role.service.js';
import { revokeAllForUser } from './session.service.js';

const shape = (m, u) => ({
  membershipId: String(m._id), userId: String(u._id), email: u.email, firstName: u.firstName, lastName: u.lastName,
  phone: u.phone, roleKey: m.roleKey, status: m.status, userStatus: u.status, mfaEnabled: Boolean(u.mfa?.enabled),
  lastLoginAt: u.lastLoginAt, joinedAt: m.joinedAt ?? m.createdAt,
});

export async function listMembers(auth, query) {
  const paging = parsePagination(query);
  const match = { organizationId: new mongoose.Types.ObjectId(auth.organizationId), ...(query.role && { roleKey: query.role }), ...(query.status && { status: query.status }) };
  const re = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
  const pipeline = [
    { $match: match },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
    { $unwind: '$user' },
    ...(re ? [{ $match: { $or: [{ 'user.firstName': re }, { 'user.lastName': re }, { 'user.email': re }] } }] : []),
    { $facet: {
      items: [{ $sort: { createdAt: -1 } }, { $skip: paging.skip }, { $limit: paging.limit }],
      total: [{ $count: 'n' }],
    } },
  ];
  const [res] = await Membership.aggregate(pipeline);
  return { items: res.items.map((m) => shape(m, m.user)), meta: pageMeta(paging, res.total[0]?.n ?? 0) };
}

export async function inviteMember(auth, input, ctx) {
  if (input.roleKey === 'patient') throw conflict('Patients register through the patient portal', 'ROLE_NOT_INVITABLE');
  const role = await resolveRole(auth.organizationId, input.roleKey);
  if (!canAssignRole(auth.permissions, role.permissions)) throw forbidden('You cannot assign a role with more access than your own', 'PERMISSION_ESCALATION');

  const email = input.email.toLowerCase();
  if (await User.exists({ email })) {
    // Known limitation (documented): cross-organization invitations need an acceptance flow (Phase 3).
    throw conflict('This email already has an AXIOM HealthAI account. Ask them to use a different email for now.', 'EMAIL_IN_USE');
  }
  const token = randomToken(32);
  const unusable = await hashPassword(randomToken(32));
  const { user, membership } = await runInTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    const [u] = await User.create([{
      email, passwordHash: unusable, firstName: input.firstName, lastName: input.lastName, phone: input.phone, status: 'invited',
      passwordResetTokenHash: hashToken(token), passwordResetExpires: new Date(Date.now() + 7 * 86_400_000), lastActiveOrganizationId: auth.organizationId,
    }], opts);
    const m = await tenantRepo(Membership, auth.organizationId).create({ userId: u._id, roleKey: role.key, status: 'active', invitedBy: auth.userId }, { session });
    return { user: u, membership: m };
  });
  await mail.sendInvite(user, token, auth.organization.name, `${auth.user.firstName} ${auth.user.lastName}`);
  await recordAudit({ ctx, auth, action: 'member.invited', resourceType: 'membership', resourceId: membership._id, metadata: { roleKey: role.key } });
  return shape(membership, user);
}

export async function updateMember(auth, membershipId, input, ctx) {
  const repo = tenantRepo(Membership, auth.organizationId);
  const target = await repo.findById(membershipId);
  if (!target) throw notFound('Member not found');
  if (String(target.userId) === auth.userId) throw forbidden('You cannot change your own role or status', 'SELF_MODIFICATION');
  if (target.roleKey === 'patient' || input.roleKey === 'patient') throw conflict('Patient access is managed through patient records', 'ROLE_NOT_EDITABLE');

  // Cannot modify someone who holds more access than you do, nor assign more than you hold.
  const current = await resolveRole(auth.organizationId, target.roleKey).catch(() => ({ permissions: [] }));
  if (!canAssignRole(auth.permissions, current.permissions)) throw forbidden('You cannot modify a member with more access than your own', 'PERMISSION_ESCALATION');
  if (input.roleKey) {
    const next = await resolveRole(auth.organizationId, input.roleKey);
    if (!canAssignRole(auth.permissions, next.permissions)) throw forbidden('You cannot assign a role with more access than your own', 'PERMISSION_ESCALATION');
  }

  const losesAdmin = ORG_ADMIN_ROLE_KEYS.includes(target.roleKey) && target.status === 'active'
    && ((input.roleKey && !ORG_ADMIN_ROLE_KEYS.includes(input.roleKey)) || input.status === 'suspended');
  if (losesAdmin) {
    const admins = await repo.count({ roleKey: { $in: ORG_ADMIN_ROLE_KEYS }, status: 'active' });
    if (admins <= 1) throw conflict('An organization must keep at least one active admin', 'LAST_ORG_ADMIN');
  }

  const updated = await repo.updateById(membershipId, { ...input, accountDeletionSuspendedAt: null });
  if (input.status === 'suspended') await revokeAllForUser(target.userId, { reason: 'membership_suspended' });
  const user = await User.findById(updated.userId);
  await recordAudit({ ctx, auth, action: 'member.updated', resourceType: 'membership', resourceId: membershipId, metadata: { from: { roleKey: target.roleKey, status: target.status }, to: input } });
  return shape(updated, user);
}
