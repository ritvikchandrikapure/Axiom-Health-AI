import { callerContext } from '../middleware/requestContext.js';
import * as patients from '../services/patient.service.js';
import { asyncHandler, ok } from '../utils/http.js';

export const list = asyncHandler(async (req, res) => { const { items, meta } = await patients.listPatients(req.auth, req.validated.query, callerContext(req)); return ok(res, items, meta); });
export const get = asyncHandler(async (req, res) => ok(res, await patients.getPatient(req.auth, req.validated.params.patientId, callerContext(req))));
export const create = asyncHandler(async (req, res) => ok(res, await patients.createPatient(req.auth, req.validated.body, callerContext(req)), undefined, 201));
export const update = asyncHandler(async (req, res) => ok(res, await patients.updatePatient(req.auth, req.validated.params.patientId, req.validated.body, callerContext(req))));
export const getMe = asyncHandler(async (req, res) => ok(res, await patients.getOwnProfile(req.auth)));
export const updateMe = asyncHandler(async (req, res) => ok(res, await patients.updateOwnProfile(req.auth, req.validated.body, callerContext(req))));
