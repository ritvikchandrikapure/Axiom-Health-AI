import { Router } from 'express';
import { z } from 'zod';
import { changeLifecycle } from '../services/organizationLifecycle.service.js';
import { callerContext } from '../middleware/requestContext.js';
import { asyncHandler, ok } from '../utils/http.js';
import * as c from '../controllers/organization.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import * as v from '../validators/organization.js';
import * as rv from '../validators/role.js';

export function organizationRoutes() {
  const r = Router();
  const guard = [authenticate, requireTenant];

  r.get('/organization', ...guard, requirePermission('organization:read'), c.getOrganization);
  r.patch('/organization', ...guard, requirePermission('organization:update'), validate({ body: v.updateOrganization }), c.updateOrganization);
  r.patch('/organization/lifecycle', ...guard, requirePermission('organization:update'), validate({ body: z.object({ status: z.enum(['deactivated', 'closed']), reason: z.string().trim().min(5).max(500), confirmName: z.string().min(2).max(120) }).strict() }), asyncHandler(async (req, res) => ok(res, await changeLifecycle(req.auth, req.auth.organizationId, req.validated.body, callerContext(req), 'owner'))));
  r.get('/organization/stats', ...guard, requirePermission('organization:update'), c.stats);

  r.get('/organization/members', ...guard, requirePermission('member:read'), validate({ query: v.memberQuery }), c.listMembers);
  r.post('/organization/members', ...guard, requirePermission('member:invite'), validate({ body: v.inviteMember }), c.inviteMember);
  r.patch('/organization/members/:membershipId', ...guard, requirePermission('member:update'), validate({ params: idParam('membershipId'), body: v.updateMember }), c.updateMember);

  r.get('/roles', ...guard, requirePermission('role:read'), c.listRoles);
  r.get('/permissions', ...guard, requirePermission('role:read'), c.permissionCatalog);
  r.post('/roles', ...guard, requirePermission('role:manage'), validate({ body: rv.createRole }), c.createRole);
  r.patch('/roles/:roleId', ...guard, requirePermission('role:manage'), validate({ params: idParam('roleId'), body: rv.updateRole }), c.updateRole);
  r.delete('/roles/:roleId', ...guard, requirePermission('role:manage'), validate({ params: idParam('roleId') }), c.deleteRole);
  return r;
}
