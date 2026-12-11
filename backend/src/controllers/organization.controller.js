import { callerContext } from '../middleware/requestContext.js';
import * as orgs from '../services/organization.service.js';
import * as members from '../services/member.service.js';
import * as roles from '../services/role.service.js';
import { ALL_PERMISSIONS, isClinicalPermission, isGrantableToOrgRole, permissionGroupOf } from '../constants/permissions.js';
import { asyncHandler, ok } from '../utils/http.js';

export const getOrganization = asyncHandler(async (req, res) => ok(res, await orgs.getOrganization(req.auth)));
export const updateOrganization = asyncHandler(async (req, res) => ok(res, await orgs.updateOrganization(req.auth, req.validated.body, callerContext(req))));
export const stats = asyncHandler(async (req, res) => ok(res, await orgs.organizationStats(req.auth)));

export const listMembers = asyncHandler(async (req, res) => { const { items, meta } = await members.listMembers(req.auth, req.validated.query); return ok(res, items, meta); });
export const inviteMember = asyncHandler(async (req, res) => ok(res, await members.inviteMember(req.auth, req.validated.body, callerContext(req)), undefined, 201));
export const updateMember = asyncHandler(async (req, res) => ok(res, await members.updateMember(req.auth, req.validated.params.membershipId, req.validated.body, callerContext(req))));

export const listRoles = asyncHandler(async (req, res) => ok(res, await roles.listRoles(req.auth)));
export const createRole = asyncHandler(async (req, res) => ok(res, await roles.createRole(req.auth, req.validated.body, callerContext(req)), undefined, 201));
export const updateRole = asyncHandler(async (req, res) => ok(res, await roles.updateRole(req.auth, req.validated.params.roleId, req.validated.body, callerContext(req))));
export const deleteRole = asyncHandler(async (req, res) => { await roles.deleteRole(req.auth, req.validated.params.roleId, callerContext(req)); return ok(res, { deleted: true }); });

/** Catalog for the role editor: everything grantable in an org, flagged with whether the caller may grant it. */
export const permissionCatalog = asyncHandler(async (req, res) => ok(res, ALL_PERMISSIONS.filter(isGrantableToOrgRole).map((key) => ({
  key, group: permissionGroupOf(key), clinical: isClinicalPermission(key), grantable: req.auth.permissions.has('role:assign_any') || req.auth.permissions.has(key),
}))));
