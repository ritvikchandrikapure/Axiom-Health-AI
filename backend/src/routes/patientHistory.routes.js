import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Membership, Patient, Organization, MedicalDocument, ChatMessage, Payment, FollowUp, unscoped } from '../models/index.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { historicalPatientAllowed, RETIRED_DEMO_SLUG } from '../utils/organizationLifecycle.js';
import { forbidden, notFound } from '../utils/httpErrors.js';
import { asyncHandler, ok } from '../utils/http.js';
import { objectId } from '../validators/common.js';
import { myRecords } from '../services/clinical.service.js';
import { listMine } from '../services/appointment.service.js';
import { listDocuments, downloadDocument } from '../services/ai.service.js';
import { recordAudit } from '../services/audit.service.js';

// Separate read-only surface. Never issue a tenant session for a closed provider.
function assertPatient(auth) { if (!historicalPatientAllowed(auth)) throw forbidden(); }
async function ownHistoryContext(auth, organizationId) {
  assertPatient(auth);
  const [member, org, patient] = await Promise.all([
    tenantRepo(Membership, organizationId).findOne({ userId: auth.userId, roleKey: 'patient', status: 'active' }).lean(),
    Organization.findById(organizationId).select('name status timezone').lean(),
    tenantRepo(Patient, organizationId).findOne({ userId: auth.userId }).select('_id').lean(),
  ]);
  if (!member || !org || !patient) throw notFound('Patient history not found');
  // Used only internally by patient-scoped read services. No clinical permissions or write routes.
  return { patient, auth: { ...auth, organizationId, organization: org, roleKey: 'patient', permissions: new Set(['self:records:read']) } };
}
const params = z.object({ organizationId: objectId });
const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict();
export function patientHistoryRoutes() {
  const r = Router();
  r.get('/patient-history/providers', authenticate, asyncHandler(async (req,res) => {
    assertPatient(req.auth);
    const memberships = await unscoped(Membership.find({ userId: req.auth.userId, roleKey: 'patient', status: 'active' })).select('organizationId').lean();
    const ids = memberships.map(m=>m.organizationId);
    const records = await unscoped(Patient.find({ organizationId: { $in: ids }, userId: req.auth.userId })).select('organizationId').lean();
    const orgs = await Organization.find({ _id: { $in: records.map(p=>p.organizationId) } }).select('name slug status timezone type').sort({ name: 1 }).lean();
    await recordAudit({ ctx: callerContext(req), auth: req.auth, action:'patient.history.providers', category:'phi', strict:true });
    ok(res, orgs.map(o=>({ id:String(o._id), name:o.name, status:o.slug===RETIRED_DEMO_SLUG?'closed':o.status, timezone:o.timezone, type:o.type })));
  }));
  r.get('/patient-history/:organizationId', authenticate, validate({params, query: pageQuery}), asyncHandler(async(req,res)=>{
    const { auth, patient } = await ownHistoryContext(req.auth, req.validated.params.organizationId);
    const ctx = callerContext(req), page = req.validated.query.page, limit = 20, skip = (page-1)*limit;
    const options = { sort:{ createdAt:-1, _id:-1 }, limit, skip };
    const [records, appointments, documents, messages, payments, followups] = await Promise.all([
      myRecords(auth,ctx,{limit,skip}), listMine(auth,{page,limit,order:'desc'}), listDocuments(auth,patient._id,ctx,{limit,skip}),
      tenantRepo(ChatMessage,auth.organizationId).find({patientId:patient._id},{...options,select:'appointmentId senderRole kind body file.originalName createdAt'}).lean(),
      tenantRepo(Payment,auth.organizationId).find({patientId:patient._id},{...options,select:'description amountMinor currency status provider receiptNumber createdAt paidAt'}).lean(),
      tenantRepo(FollowUp,auth.organizationId).find({patientId:patient._id},{...options,select:'title instructions dueDate status createdAt'}).lean(),
    ]);
    await recordAudit({ctx,auth,action:'patient.history.read',category:'phi',resourceType:'patient',resourceId:patient._id,strict:true});
    ok(res,{...records,appointments:appointments.items,documents,messages,payments,followups,page,limit});
  }));
  r.get('/patient-history/:organizationId/documents/:documentId/download', authenticate, validate({params:params.extend({documentId:objectId})}), asyncHandler(async(req,res)=>{
    const {auth,patient} = await ownHistoryContext(req.auth,req.validated.params.organizationId);
    const id=req.validated.params.documentId;
    if(!await tenantRepo(MedicalDocument,auth.organizationId).findOne({_id:id,patientId:patient._id})) throw notFound('Document not found');
    const file=await downloadDocument(auth,id,callerContext(req));
    res.set('Cache-Control','no-store').type(file.contentType).attachment(file.fileName).send(file.buffer);
  }));
  return r;
}
