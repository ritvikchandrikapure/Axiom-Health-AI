import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requireTenant, requirePermission } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Appointment, Patient, Organization, MedicalDocument, FollowUp } from '../models/index.js';
import { tenantRepo, scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler, ok } from '../utils/http.js';
import { notFound, conflict, badRequest } from '../utils/httpErrors.js';
import { objectId, isoDate, idParam } from '../validators/common.js';
import { addDays, zonedDateString, zonedToUtc } from '../utils/slots.js';
import { queuePositions, followUpState } from '../utils/careJourney.js';
import { decorate, changeStatus } from '../services/appointment.service.js';
import { recordAudit } from '../services/audit.service.js';
import { listDocuments, downloadDocument, uploadDocument } from '../services/ai.service.js';
import { uploadDocument as uploadSchema } from '../validators/ai.js';

const repo = (req, model) => tenantRepo(model, req.auth.organizationId);
const today = (req) => zonedDateString(new Date(), req.auth.organization.timezone);
const audit = (req, action, resourceType, resourceId) => recordAudit({ ctx: callerContext(req), auth: req.auth, action, resourceType, resourceId, category: 'phi', strict: true });
async function ownPatient(req) {
  const p = await repo(req, Patient).findOne({ userId: req.auth.userId });
  if (!p) throw notFound('No patient record is linked to this account');
  return p;
}
async function queue(req) {
  const tz = req.auth.organization.timezone;
  const date = today(req);
  const rows = await repo(req, Appointment).find({ mode: 'in_person', status: 'checked_in', checkedInAt: { $gte: zonedToUtc(date, '00:00', tz), $lt: zonedToUtc(addDays(date, 1), '00:00', tz) } }).lean();
  return queuePositions(rows);
}
const taskView = (req, t) => ({ id: String(t._id), title: t.title, instructions: t.instructions, dueDate: t.dueDate, status: t.status, displayStatus: followUpState(t, today(req)), closedAt: t.closedAt });
async function tasks(req, patientId) {
  const rows = await repo(req, FollowUp).find({ patientId }, { sort: { dueDate: 1, _id: 1 }, limit: 100 }).lean();
  return rows.map(t => taskView(req, t));
}
export function journeyRoutes() {
  const r = Router(); const guard = [authenticate, requireTenant];
  const self = requirePermission('self:appointments:manage');
  const records = requirePermission('self:records:read');
  const clinical = requirePermission('clinical:read');
  const sign = requirePermission('clinical:sign');
  r.get('/journey/me', ...guard, self, asyncHandler(async (req, res) => {
    const p = await ownPatient(req);
    const now = new Date();
    const [org, appointments, waiting] = await Promise.all([
      Organization.findById(req.auth.organizationId).select('name slug timezone address contactPhone').lean(),
      repo(req, Appointment).find({ patientId: p._id, $or: [{ status: 'scheduled', start: { $gte: now } }, { status: 'checked_in' }, { status: 'scheduled', start: { $gte: zonedToUtc(today(req), '00:00', req.auth.organization.timezone), $lt: now } }] }, { sort: { start: 1 }, limit: 30 }).lean(), queue(req),
    ]);
    const canRead = req.auth.permissions.has('self:records:read');
    const [followUps, pendingReports] = canRead ? await Promise.all([tasks(req, p._id), repo(req, MedicalDocument).count({ patientId: p._id, reviewedAt: null })]) : [[], 0];
    await audit(req, 'journey.self_read', 'patient', p._id);
    ok(res, { clinic: org, appointments: await decorate(req.auth, appointments), queue: waiting.filter(a => String(a.patientId) === String(p._id)).map(a => ({ appointmentId: String(a._id), position: a.position, ahead: a.ahead })), followUps, pendingReports, today: today(req), updatedAt: now });
  }));
  r.get('/journey/queue', ...guard, requirePermission('appointment:read'), asyncHandler(async (req, res) => {
    const rows = await queue(req);
    const visible = ['doctor','clinic_owner_doctor'].includes(req.auth.roleKey) ? rows.filter(a => String(a.doctorUserId) === req.auth.userId) : rows;
    await audit(req, 'journey.queue_read', 'organization', req.auth.organizationId);
    const items = await decorate(req.auth, visible);
    ok(res, { items: items.map((a, i) => ({ ...a, position: visible[i].position, ahead: visible[i].ahead })), updatedAt: new Date() });
  }));
  r.get('/journey/check-in/:appointmentId', ...guard, requirePermission('appointment:manage'), validate({ params: idParam('appointmentId') }), asyncHandler(async (req, res) => {
    const a = await repo(req, Appointment).findById(req.validated.params.appointmentId);
    if (!a || (['doctor','clinic_owner_doctor'].includes(req.auth.roleKey) && String(a.doctorUserId) !== req.auth.userId)) throw notFound('Appointment not found');
    if (a.mode !== 'in_person' || zonedDateString(a.start, req.auth.organization.timezone) !== today(req) || a.status !== 'scheduled') throw conflict('Only today’s scheduled in-person appointments can be checked in');
    const row = (await decorate(req.auth, [a.toObject()]))[0];
    await audit(req, 'journey.checkin_lookup', 'appointment', a._id);
    ok(res, { id: row.id, patientName: row.patientName, patientMrn: row.patientMrn, doctorName: row.doctorName, start: row.start });
  }));
  r.post('/journey/check-in', ...guard, requirePermission('appointment:manage'), validate({ body: z.object({ appointmentId: objectId }).strict() }), asyncHandler(async (req, res) => {
    const a = await repo(req, Appointment).findById(req.validated.body.appointmentId);
    if (!a || (['doctor','clinic_owner_doctor'].includes(req.auth.roleKey) && String(a.doctorUserId) !== req.auth.userId)) throw notFound('Appointment not found');
    if (a.mode !== 'in_person' || zonedDateString(a.start, req.auth.organization.timezone) !== today(req)) throw conflict('Only today’s in-person appointments can be checked in');
    if (a.status !== 'scheduled') throw conflict('Appointment is already checked in or closed');
    ok(res, await changeStatus(req.auth, String(a._id), { status: 'checked_in' }, callerContext(req)));
  }));
  r.get('/journey/me/documents', ...guard, records, asyncHandler(async (req, res) => ok(res, await listDocuments(req.auth, (await ownPatient(req))._id, callerContext(req)))));
  r.post('/journey/me/documents', ...guard, records, validate({ body: uploadSchema.omit({ patientId: true }) }), asyncHandler(async (req, res) => {
    const p = await ownPatient(req);
    ok(res, await uploadDocument(req.auth, { ...req.validated.body, patientId: p._id }, callerContext(req)), undefined, 201);
  }));
  r.get('/journey/me/documents/:documentId/download', ...guard, records, validate({ params: idParam('documentId') }), asyncHandler(async (req, res) => {
    const p = await ownPatient(req); const id = req.validated.params.documentId;
    if (!(await repo(req, MedicalDocument).findOne({ _id: id, patientId: p._id }))) throw notFound('Document not found');
    const file = await downloadDocument(req.auth, id, callerContext(req));
    res.set('Cache-Control', 'no-store').type(file.contentType).attachment(file.fileName).send(file.buffer);
  }));
  r.post('/journey/documents/:documentId/review', ...guard, sign, validate({ params: idParam('documentId'), body: z.object({ note: z.string().trim().min(3).max(1200) }).strict() }), asyncHandler(async (req, res) => {
    const id = req.validated.params.documentId;
    const updated = await MedicalDocument.findOneAndUpdate(scopeFilter(req.auth.organizationId, { _id: id, reviewedAt: null }), { $set: { reviewNote: req.validated.body.note, reviewedAt: new Date(), reviewedBy: req.auth.userId } }, { new: true, runValidators: true });
    if (!updated) throw conflict('Document not found or already reviewed');
    await audit(req, 'journey.report_reviewed', 'document', id); ok(res, { id, reviewedAt: updated.reviewedAt });
  }));
  r.get('/journey/patients/:patientId/follow-ups', ...guard, clinical, validate({ params: idParam('patientId') }), asyncHandler(async (req, res) => {
    const id = req.validated.params.patientId; if (!(await repo(req, Patient).findById(id))) throw notFound('Patient not found');
    await audit(req, 'journey.followups_read', 'patient', id); ok(res, await tasks(req, id));
  }));
  r.post('/journey/patients/:patientId/follow-ups', ...guard, sign, validate({ params: idParam('patientId'), body: z.object({ title: z.string().trim().min(3).max(160), instructions: z.string().trim().max(1200).optional(), dueDate: isoDate }).strict() }), asyncHandler(async (req, res) => {
    const id = req.validated.params.patientId; if (!(await repo(req, Patient).findById(id))) throw notFound('Patient not found');
    if (req.validated.body.dueDate < today(req)) throw badRequest('Due date must be today or later');
    const task = await repo(req, FollowUp).create({ ...req.validated.body, patientId: id, createdBy: req.auth.userId });
    await audit(req, 'journey.followup_created', 'followup', task._id); ok(res, taskView(req, task), undefined, 201);
  }));
  r.patch('/journey/follow-ups/:taskId', ...guard, sign, validate({ params: idParam('taskId'), body: z.object({ status: z.enum(['completed','cancelled']) }).strict() }), asyncHandler(async (req, res) => {
    const id = req.validated.params.taskId;
    const task = await FollowUp.findOneAndUpdate(scopeFilter(req.auth.organizationId, { _id: id, status: 'pending' }), { $set: { status: req.validated.body.status, closedBy: req.auth.userId, closedAt: new Date() } }, { new: true, runValidators: true });
    if (!task) throw conflict('Follow-up not found or already closed');
    await audit(req, 'journey.followup_closed', 'followup', id); ok(res, taskView(req, task));
  }));
  return r;
}
