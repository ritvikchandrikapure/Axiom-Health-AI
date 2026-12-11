import * as audit from '../services/audit.service.js';
import * as platform from '../services/platform.service.js';
import { callerContext } from '../middleware/requestContext.js';
import { asyncHandler, ok } from '../utils/http.js';

export const listOrgAudit = asyncHandler(async (req, res) => { const { items, meta } = await audit.listOrgAudit(req.auth.organizationId, req.validated.query); return ok(res, items, meta); });
export const listPlatformAudit = asyncHandler(async (req, res) => { const { items, meta } = await audit.listPlatformAudit(req.validated.query); return ok(res, items, meta); });
export const platformStats = asyncHandler(async (_req, res) => ok(res, await platform.platformStats()));
export const listOrganizations = asyncHandler(async (req, res) => { const { items, meta } = await platform.listOrganizations(req.validated.query); return ok(res, items, meta); });
export const setOrganizationStatus = asyncHandler(async (req, res) => ok(res, await platform.setOrganizationStatus(req.auth, req.validated.params.organizationId, req.validated.body, callerContext(req))));
