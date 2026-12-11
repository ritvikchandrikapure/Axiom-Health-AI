import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Patient, EmergencyIncident, User, Membership } from '../models/index.js';
import { tenantRepo, scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler, ok } from '../utils/http.js';
import { notFound, conflict, forbidden } from '../utils/httpErrors.js';
import { idParam } from '../validators/common.js';
import { getEnv } from '../config/env.js';
import { encryptField, decryptField, hashToken } from '../utils/crypto.js';
import { recordAudit } from '../services/audit.service.js';
import { EMERGENCY_TYPES, emergencyCodePattern, newEmergencyId, expiresInDays, INCIDENT_TTL_DAYS, canAdvanceIncident, validLocation } from '../utils/emergency.js';

const repo = (req, model) => tenantRepo(model, req.auth.organizationId);
const audit = (req, action, resourceType, resourceId) => recordAudit({ ctx: callerContext(req), auth: req.auth, action, resourceType, resourceId, category: 'phi', strict: true });
const self = requirePermission('self:records:read');
const staff = requirePermission('emergency:review');
const location = z.object({ latitude: z.number(), longitude: z.number(), accuracy: z.number() }).strict().refine(validLocation, 'Invalid location');
const reportSchema = z.object({ clientRequestId: z.string().uuid(), subject: z.enum(['self','other']), kind: z.enum(EMERGENCY_TYPES), landmark: z.string().trim().max(200), notes: z.string().trim().max(500), location: location.optional(), consent: z.literal(true) }).strict().refine(v => !!v.landmark || !!v.location, { message: 'Provide a landmark or location', path: ['landmark'] });
const dateActive = () => ({ $gt: new Date() });
const own = async (req, select) => {
  if (req.auth.roleKey !== 'patient') throw forbidden();
  const p = await repo(req, Patient).findOne({ userId: req.auth.userId, status: 'active' }, { select });
  if (!p) throw notFound('No active patient record at this clinic');
  return p;
};
const view = (r) => ({ id: String(r._id), subject: r.subject, kind: r.kind, status: r.status, createdAt: r.createdAt, acknowledgedAt: r.acknowledgedAt, closedAt: r.closedAt, expiresAt: r.expiresAt, ...JSON.parse(decryptField(r.detailEnc, getEnv().FIELD_ENCRYPTION_KEY)) });
const activeReports = () => ({ expiresAt: dateActive() });
export function emergencyRoutes() {
  const r = Router();
  r.use('/emergency', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const guard = [authenticate, requireTenant];
  r.get('/emergency/me/id', ...guard, self, asyncHandler(async (req,res) => {
    const p = await own(req, '+emergencyIdExpiresAt +emergencyIdHash');
    await audit(req,'emergency.id_status','patient',p._id);
    ok(res, { active: !!p.emergencyIdHash && p.emergencyIdExpiresAt > new Date(), expiresAt: p.emergencyIdExpiresAt });
  }));
  r.post('/emergency/me/id', ...guard, self, validate({ body: z.object({ consent: z.literal(true), includeIntake: z.boolean().default(false) }).strict() }), asyncHandler(async (req,res) => {
    const p = await own(req);
    const { code, hash, expiresAt } = newEmergencyId();
    await audit(req,'emergency.id_issued','patient',p._id);
    await repo(req,Patient).updateById(p._id, { $set: { emergencyIdHash: hash, emergencyIdExpiresAt: expiresAt, emergencyIdIncludesIntake: req.validated.body.includeIntake } });
    ok(res,{ code, expiresAt },undefined,201);
  }));
  r.delete('/emergency/me/id', ...guard, self, asyncHandler(async (req,res) => {
    const p = await own(req);
    await audit(req,'emergency.id_revoked','patient',p._id);
    await repo(req,Patient).updateById(p._id, { $unset: { emergencyIdHash: 1, emergencyIdExpiresAt: 1, emergencyIdIncludesIntake: 1 } });
    ok(res,{ active:false });
  }));
  r.post('/emergency/identify', ...guard, requirePermission('clinical:read'), validate({ body: z.object({ code: z.string().regex(emergencyCodePattern), emergencyPurpose: z.literal(true) }).strict() }), asyncHandler(async (req,res) => {
    const p = await repo(req,Patient).findOne({ emergencyIdHash: hashToken(req.validated.body.code), emergencyIdExpiresAt: dateActive(), status: 'active' }, { select: 'firstName lastName bloodGroup allergies emergencyContact userId updatedAt mrn dateOfBirth phone address +emergencyIdIncludesIntake' }).lean();
    if (!p?.userId) throw notFound('Emergency ID unavailable for this clinic');
    const [u,m] = await Promise.all([User.findById(p.userId).select('status deletionScheduledAt').lean(), Membership.findOne({ organizationId: req.auth.organizationId, userId: p.userId, status: 'active', roleKey: 'patient' }).lean()]);
    if (!m || !u || !(u.status === 'active' || (u.status === 'pending_verification' && !getEnv().REQUIRE_EMAIL_VERIFICATION)) || u.deletionScheduledAt) throw notFound('Emergency ID unavailable for this clinic');
    await audit(req,'emergency.id_accessed','patient',p._id);
    const intake = p.emergencyIdIncludesIntake ? {
      mrn: p.mrn, dateOfBirth: p.dateOfBirth?.toISOString().slice(0, 10), phone: p.phone, address: p.address,
    } : undefined;
    ok(res,{ intake, name: [p.firstName,p.lastName].join(' '), bloodGroup: p.bloodGroup, allergies: (p.allergies || []).map(({substance,reaction,severity}) => ({substance,reaction,severity})), emergencyContact: p.emergencyContact, updatedAt:p.updatedAt });
  }));
  r.get('/emergency/me/incidents', ...guard, self, asyncHandler(async (req,res) => {
    await own(req); await audit(req,'emergency.incidents_self_read','organization',req.auth.organizationId);
    const rows = await repo(req,EmergencyIncident).find({ ...activeReports(), reporterUserId:req.auth.userId },{select:'+detailEnc',sort:{createdAt:-1},limit:50}).lean();
    ok(res,rows.map(view));
  }));
  r.post('/emergency/me/incidents', ...guard, self, validate({body:reportSchema}), asyncHandler(async (req,res) => {
    await own(req);
    const {clientRequestId,subject,kind,landmark,notes,location} = req.validated.body;
    const find = () => repo(req,EmergencyIncident).findOne({reporterUserId:req.auth.userId,clientRequestId,...activeReports()},{select:'+detailEnc'});
    let row = await find();
    if (!row) {
      await audit(req,'emergency.incident_submit','organization',req.auth.organizationId);
      try { row = await repo(req,EmergencyIncident).create({reporterUserId:req.auth.userId,clientRequestId,subject,kind,detailEnc:encryptField(JSON.stringify({landmark,notes,location}),getEnv().FIELD_ENCRYPTION_KEY),expiresAt:expiresInDays(new Date(),INCIDENT_TTL_DAYS)}); }
      catch(err) { if (err.code !== 11000) throw err; row = await find(); if (!row) throw conflict('Report key already used. Start a new report.'); }
    }
    ok(res,view(row),undefined,201);
  }));
  r.get('/emergency/incidents', ...guard, staff, asyncHandler(async (req,res) => {
    await audit(req,'emergency.incidents_staff_read','organization',req.auth.organizationId);
    const rows = await repo(req,EmergencyIncident).find({...activeReports(),status:{$in:['recorded','acknowledged']}},{select:'+detailEnc',sort:{createdAt:1},limit:100}).lean();
    ok(res,rows.map(view));
  }));
  r.patch('/emergency/incidents/:incidentId/status', ...guard, staff, validate({params:idParam('incidentId'),body:z.object({status:z.enum(['acknowledged','closed'])}).strict()}), asyncHandler(async (req,res) => {
    const id=req.validated.params.incidentId, to=req.validated.body.status;
    const row=await repo(req,EmergencyIncident).findOne({_id:id,...activeReports()});
    if(!row) throw notFound('Incident not found');
    if(!canAdvanceIncident(row.status,to)) throw conflict('Report status changed. Refresh and try again.');
    await audit(req,`emergency.incident_${to}`,'emergency_incident',id);
    const result=await EmergencyIncident.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,status:row.status,...activeReports()}),{$set:{status:to,[`${to}At`]:new Date(),[`${to}By`]:req.auth.userId}},{new:true,runValidators:true});
    if(!result) throw conflict('Report status changed. Refresh and try again.');
    ok(res,{id,status:result.status});
  }));
  return r;
}
