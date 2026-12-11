import { getEnv } from '../config/env.js';
import { callerContext } from '../middleware/requestContext.js';
import * as auth from '../services/auth.service.js';
import * as accountDeletion from '../services/accountDeletion.service.js';
import * as mfa from '../services/mfa.service.js';
import * as sessions from '../services/session.service.js';
import { notFound, unauthorized } from '../utils/httpErrors.js';
import { asyncHandler, ok } from '../utils/http.js';

export const REFRESH_COOKIE = 'axiom_rt';
const cookieOptions = () => {
  const env = getEnv();
  return { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/api/v1/auth' };
};
const setRefreshCookie = (res, token) => res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(), maxAge: getEnv().REFRESH_TOKEN_TTL_DAYS * 86_400_000 });
const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE, cookieOptions());

/** The refresh token travels only in the httpOnly cookie, never in a response body. */
function sendSession(res, result, status = 200) {
  const { refreshToken, ...body } = result;
  setRefreshCookie(res, refreshToken);
  return ok(res, body, undefined, status);
}

export const registerOrganization = asyncHandler(async (req, res) =>
  ok(res, await auth.registerOrganization(req.validated.body, callerContext(req)), undefined, 202));
export const registerPatient = asyncHandler(async (req, res) =>
  ok(res, await auth.registerPatient(req.validated.body, callerContext(req)), undefined, 202));
export const joinOrganization = asyncHandler(async (req, res) =>
  ok(res, await auth.joinOrganization(req.auth, req.validated.body, callerContext(req))));
export const listBookingOrganizations = asyncHandler(async (req, res) => {
  const { items, meta } = await auth.listBookingOrganizations(req.auth, req.validated.query);
  return ok(res, items, meta);
});
export const selectBookingOrganization = asyncHandler(async (req, res) =>
  ok(res, await auth.selectBookingOrganization(req.auth, req.validated.body, callerContext(req))));

export const login = asyncHandler(async (req, res) => {
  const result = await auth.login(req.validated.body, callerContext(req));
  if (result.mfaRequired) return ok(res, result);
  return sendSession(res, result);
});
export const mfaLogin = asyncHandler(async (req, res) => sendSession(res, await auth.completeMfaLogin(req.validated.body, callerContext(req))));

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw unauthorized('Please sign in', 'NO_REFRESH_TOKEN');
  try {
    return sendSession(res, await auth.refresh(token, callerContext(req)));
  } catch (err) {
    if (err.code !== 'REFRESH_RACE') clearRefreshCookie(res);
    throw err;
  }
});

export const logout = asyncHandler(async (req, res) => {
  await auth.logout(req.cookies?.[REFRESH_COOKIE], callerContext(req));
  clearRefreshCookie(res);
  return ok(res, { loggedOut: true });
});
export const logoutAll = asyncHandler(async (req, res) => {
  await sessions.revokeAllForUser(req.auth.userId, { reason: 'logout_all' });
  clearRefreshCookie(res);
  return ok(res, { loggedOut: true });
});

export const me = asyncHandler(async (req, res) => ok(res, await auth.me(req.auth)));
export const switchOrganization = asyncHandler(async (req, res) =>
  ok(res, await auth.switchOrganization(req.auth, req.validated.body.organizationId, callerContext(req))));

export const verifyEmail = asyncHandler(async (req, res) => { await auth.verifyEmail(req.validated.body.token, callerContext(req)); return ok(res, { verified: true }); });
export const resendVerification = asyncHandler(async (req, res) => { await auth.resendVerification(req.validated.body.email); return ok(res, { accepted: true }, undefined, 202); });
export const forgotPassword = asyncHandler(async (req, res) => { await auth.forgotPassword(req.validated.body.email, callerContext(req)); return ok(res, { accepted: true }, undefined, 202); });
export const resetPassword = asyncHandler(async (req, res) => { await auth.resetPassword(req.validated.body, callerContext(req)); return ok(res, { reset: true }); });
export const changePassword = asyncHandler(async (req, res) => ok(res, await auth.changePassword(req.auth, req.validated.body, callerContext(req))));
export const updateProfile = asyncHandler(async (req, res) => ok(res, await auth.updateProfile(req.auth, req.validated.body, callerContext(req))));
export const deactivateAccount = asyncHandler(async (req, res) => {
  const result = await accountDeletion.requestAccountDeletion(req.auth, req.validated.body, callerContext(req));
  clearRefreshCookie(res);
  return ok(res, result, undefined, 202);
});

export const mfaSetup = asyncHandler(async (req, res) => ok(res, await mfa.beginMfaSetup(req.auth.user)));
export const mfaEnable = asyncHandler(async (req, res) => ok(res, await mfa.enableMfa(req.auth.user, req.validated.body.code, callerContext(req))));
export const mfaDisable = asyncHandler(async (req, res) => { await mfa.disableMfa(req.auth.user, req.validated.body, callerContext(req)); return ok(res, { disabled: true }); });

export const listSessions = asyncHandler(async (req, res) => {
  const rows = await sessions.listSessions(req.auth.userId);
  return ok(res, rows.map((s) => ({ id: String(s._id), userAgent: s.userAgent, ip: s.ip, lastUsedAt: s.lastUsedAt, createdAt: s.createdAt, current: String(s._id) === req.auth.sessionId })));
});
export const revokeSession = asyncHandler(async (req, res) => {
  if (!(await sessions.revokeOwnSession(req.auth.userId, req.params.sessionId))) throw notFound('Session not found');
  return ok(res, { revoked: true });
});
export const loginHistory = asyncHandler(async (req, res) => ok(res, await auth.loginHistory(req.auth.userId)));
