import { Router } from 'express';
import * as c from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireClientHeader } from '../middleware/authorize.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/auth.js';
import { idParam } from '../validators/common.js';

export function authRoutes() {
  const r = Router();
  const limit = authLimiter();

  // public (rate limited)
  r.post('/register/organization', limit, validate({ body: v.registerOrganization }), c.registerOrganization);
  r.post('/register/patient', limit, validate({ body: v.registerPatient }), c.registerPatient);
  r.post('/join-organization', authenticate, limit, validate({ body: v.joinOrganization }), c.joinOrganization);
  r.post('/booking-context', authenticate, limit, validate({ body: v.selectBookingOrganization }), c.selectBookingOrganization);
  r.get('/booking-organizations', authenticate, validate({ query: v.bookingOrganizationsQuery }), c.listBookingOrganizations);
  r.post('/login', limit, validate({ body: v.login }), c.login);
  r.post('/mfa/login', limit, validate({ body: v.mfaLogin }), c.mfaLogin);
  r.post('/verify-email', limit, validate({ body: v.tokenOnly }), c.verifyEmail);
  r.post('/resend-verification', limit, validate({ body: v.emailOnly }), c.resendVerification);
  r.post('/forgot-password', limit, validate({ body: v.emailOnly }), c.forgotPassword);
  r.post('/reset-password', limit, validate({ body: v.resetPassword }), c.resetPassword);

  // cookie-authenticated (CSRF-guarded by custom header + SameSite=Strict)
  r.post('/refresh', requireClientHeader, c.refresh);
  r.post('/logout', requireClientHeader, c.logout);

  // access-token authenticated
  r.get('/me', authenticate, c.me);
  r.post('/switch-organization', authenticate, validate({ body: v.switchOrganization }), c.switchOrganization);
  r.post('/change-password', authenticate, limit, validate({ body: v.changePassword }), c.changePassword);
  r.patch('/profile', authenticate, limit, validate({ body: v.updateProfile }), c.updateProfile);
  r.delete('/account', authenticate, limit, validate({ body: v.deactivateAccount }), c.deactivateAccount);
  r.post('/logout-all', authenticate, c.logoutAll);
  r.get('/sessions', authenticate, c.listSessions);
  r.delete('/sessions/:sessionId', authenticate, validate({ params: idParam('sessionId') }), c.revokeSession);
  r.get('/login-history', authenticate, c.loginHistory);
  r.post('/mfa/setup', authenticate, c.mfaSetup);
  r.post('/mfa/enable', authenticate, limit, validate({ body: v.mfaCode }), c.mfaEnable);
  r.post('/mfa/disable', authenticate, limit, validate({ body: v.mfaDisable }), c.mfaDisable);
  return r;
}
