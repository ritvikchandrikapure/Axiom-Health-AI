import { Router } from 'express';
import * as c from '../controllers/audit.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { auditQuery } from '../validators/audit.js';
import { idParam } from '../validators/common.js';
import { orgQuery, orgStatus } from '../validators/platform.js';

export function auditRoutes() {
  const r = Router();
  r.get('/audit-logs', authenticate, requireTenant, requirePermission('audit:read'), validate({ query: auditQuery }), c.listOrgAudit);
  return r;
}

export function platformRoutes() {
  const r = Router();
  const guard = [authenticate];
  r.get('/platform/stats', ...guard, requirePermission('platform:stats:read'), c.platformStats);
  r.get('/platform/organizations', ...guard, requirePermission('platform:organizations:read'), validate({ query: orgQuery }), c.listOrganizations);
  r.patch('/platform/organizations/:organizationId/status', ...guard, requirePermission('platform:organizations:manage'), validate({ params: idParam('organizationId'), body: orgStatus }), c.setOrganizationStatus);
  r.get('/platform/audit-logs', ...guard, requirePermission('platform:audit:read'), validate({ query: auditQuery }), c.listPlatformAudit);
  return r;
}
