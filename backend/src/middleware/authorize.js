import { forbidden, badRequest } from '../utils/httpErrors.js';
import { canAll, canAny } from '../utils/rbac.js';

/** Caller must hold ALL listed permissions. */
export const requirePermission = (...perms) => (req, _res, next) =>
  (req.auth && canAll(req.auth.permissions, perms) ? next() : next(forbidden()));

/** Caller must hold AT LEAST ONE listed permission. */
export const requireAnyPermission = (...perms) => (req, _res, next) =>
  (req.auth && canAny(req.auth.permissions, perms) ? next() : next(forbidden()));

/** Route operates on tenant data; platform-only identities have no organization context. */
export const requireTenant = (req, _res, next) =>
  (req.auth?.organizationId ? next() : next(forbidden('Select an organization to continue', 'ORGANIZATION_CONTEXT_REQUIRED')));

/**
 * Cookie-authenticated endpoints (refresh/logout) additionally require a custom header.
 * A cross-site form or <img> cannot set it, and cross-origin XHR triggers a CORS preflight we do not allow.
 */
export const requireClientHeader = (req, _res, next) =>
  (req.get('x-axiom-client') === 'web' ? next() : next(badRequest('Missing client header', undefined, 'CLIENT_HEADER_REQUIRED')));
