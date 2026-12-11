import { conflict } from '../utils/httpErrors.js';

// These claims are constructed from a verified, server-owned auth context, never a client payload.
export const socketClaims = (auth) => ({ sub: auth.userId, sid: auth.sessionId, oid: auth.organizationId, mid: auth.membershipId, ver: auth.user.tokenVersion });
export function sameSocketAuthority(initial, fresh) {
  return ['userId', 'sessionId', 'organizationId', 'membershipId', 'roleKey', 'platformRole'].every(k => initial[k] === fresh[k]) &&
    initial.permissions.size === fresh.permissions.size && [...initial.permissions].every(p => fresh.permissions.has(p));
}
export function requireOpenSocketRoom(access, video = false) {
  if (!access.state.canJoin) throw conflict(access.state.message, access.state.blocked);
  if (video && access.appointment.mode !== 'video') throw conflict('This is not a video consultation', 'NOT_A_VIDEO_CONSULTATION');
  return access;
}
