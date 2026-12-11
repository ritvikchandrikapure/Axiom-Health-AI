import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requireTenant, requirePermission } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { callerContext } from '../middleware/requestContext.js';
import { Appointment, FollowUp, MedicalDocument, Patient } from '../models/index.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { asyncHandler, ok } from '../utils/http.js';
import { forbidden, notFound } from '../utils/httpErrors.js';
import { canRunAgentTool, ownPatientFilter, followupSummary } from '../utils/agentPolicy.js';
import { suggestAgentIntent } from '../services/ai.service.js';
import { listDoctors } from '../services/doctor.service.js';
import { recordAudit } from '../services/audit.service.js';
import { zonedDateString } from '../utils/slots.js';

const body = z.object({ tool: z.enum(['appointments', 'doctors', 'followups', 'reports']), confirmed: z.literal(true) }).strict();
export function agentRoutes() {
  const r = Router();
  r.post('/ai/agent/suggest', authenticate, requireTenant, requirePermission('self:ai:use'), aiLimiter(), validate({body:z.object({message:z.string().trim().min(1).max(300),acknowledged:z.literal(true)}).strict()}), asyncHandler(async (req,res)=>{
    res.set('Cache-Control','private, no-store');
    ok(res,await suggestAgentIntent(req.auth,req.validated.body,callerContext(req)));
  }));
  r.post('/ai/agent/read', authenticate, requireTenant, requirePermission('self:ai:use'), aiLimiter(), validate({body}), asyncHandler(async (req, res) => {
    const {tool} = req.validated.body;
    const auth = req.auth;
    if (!canRunAgentTool(auth.permissions, tool)) throw forbidden();
    const repo = Model => tenantRepo(Model, auth.organizationId);
    const now = new Date();
    let data, patient;
    if (tool === 'doctors') {
      const doctors = await listDoctors(auth, {forBooking: true});
      data = { rows: doctors.slice(0, 20).map(d => ({name:d.name, specialty:d.specialty || 'Not listed'})), total: doctors.length };
    } else {
      patient = await repo(Patient).findOne(ownPatientFilter(auth.userId), {select:'_id'}).lean();
      if (!patient) throw notFound('No patient record is linked to this account');
      const own = {patientId: patient._id};
      if (tool === 'appointments') {
        const filter = {...own, $or: [{status:'scheduled', start:{$gte:now}}, {status:'checked_in'}]};
        const [rows,total] = await Promise.all([repo(Appointment).find(filter,{select:'start mode status',sort:{start:1},limit:10}).lean(),repo(Appointment).count(filter)]);
        data = {rows:rows.map(a=>({start:a.start,mode:a.mode,status:a.status})),total};
      } else if (tool === 'followups') {
        const filter = {...own,status:'pending'};
        const [rows,total] = await Promise.all([repo(FollowUp).find(filter,{select:'title dueDate',sort:{dueDate:1},limit:20}).lean(),repo(FollowUp).count(filter)]);
        data = {rows:followupSummary(rows,zonedDateString(now,auth.organization.timezone)),total};
      } else {
        const [total,pending] = await Promise.all([repo(MedicalDocument).count(own),repo(MedicalDocument).count({...own,reviewedAt:null})]);
        data = {total,pending};
      }
    }
    await recordAudit({ctx:callerContext(req),auth,action:'ai.agent_read',category:patient?'phi':'admin',resourceType:patient?'patient':'organization',resourceId:patient?patient._id:auth.organizationId,metadata:{tool},strict:true});
    res.set('Cache-Control','private, no-store');
    ok(res,{tool,...data,asOf:now,timezone:auth.organization.timezone});
  }));
  return r;
}
