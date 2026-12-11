import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant, requireAnyPermission } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Patient, Prescription, Payment, ConnectedRequest, BedCapacity } from '../models/index.js';
import { tenantRepo, scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler, ok } from '../utils/http.js';
import { notFound, conflict, forbidden } from '../utils/httpErrors.js';
import { objectId, idParam } from '../validators/common.js';
import { getEnv } from '../config/env.js';
import { encryptField, decryptField } from '../utils/crypto.js';
import { recordAudit } from '../services/audit.service.js';
import { KINDS, STATES, ACCESS, canTransition, validCapacity, capacityView } from '../utils/connectedRules.js';
const repo = (req, model) => tenantRepo(model, req.auth.organizationId);
const audit = (req, action, resourceType, resourceId) => recordAudit({ctx:callerContext(req),auth:req.auth,action,resourceType,resourceId,category:'phi',strict:true});
const guard = [authenticate, requireTenant];
const self = requirePermission('self:records:read');
const kindSchema = z.object({kind:z.enum(KINDS)}).strict();
const listSchema = z.object({page:z.coerce.number().int().min(1).max(1000).default(1)}).strict();
const common = {clientRequestId:z.string().uuid(), consent:z.literal(true)};
const requestSchema = z.discriminatedUnion('kind',[
  z.object({...common,kind:z.literal('lab'),test:z.string().trim().min(2).max(120),collection:z.enum(['clinic','home'])}).strict(),
  z.object({...common,kind:z.literal('pharmacy'),prescriptionId:objectId}).strict(),
  z.object({...common,kind:z.literal('insurance'),purpose:z.enum(['coverage','cashless','reimbursement'])}).strict(),
]);
const own = async req => {
  if(req.auth.roleKey !== 'patient') throw forbidden();
  const p=await repo(req,Patient).findOne({userId:req.auth.userId,status:'active'},{select:'_id'});
  if(!p) throw notFound('No active patient record at this clinic');
  return p;
};
const access = (req,kind,mode) => { if(!req.auth.permissions.has(ACCESS[kind][mode])) throw forbidden(); };
const rowView = row => ({id:String(row._id),patientId:String(row.patientId),kind:row.kind,status:row.status,createdAt:row.createdAt,updatedAt:row.updatedAt,prescriptionId:row.prescriptionId ? String(row.prescriptionId):undefined,detail:JSON.parse(decryptField(row.detailEnc,getEnv().FIELD_ENCRYPTION_KEY))});
const paymentView = p => ({id:String(p._id),appointmentId:String(p.appointmentId),description:p.description,amountMinor:p.amountMinor,currency:p.currency,status:p.status,provider:p.provider,receiptNumber:p.receiptNumber,createdAt:p.createdAt});
const list = async (req,model,filter,select) => {
  const page=req.validated.query.page;
  const rows=await repo(req,model).find(filter,{select,sort:{createdAt:-1,_id:-1},skip:(page-1)*25,limit:26}).lean();
  return {rows:rows.slice(0,25),hasMore:rows.length>25,page};
};
const capacity = z.object({total:z.number().int().min(0).max(10000),available:z.number().int().min(0).max(10000)});
const capacityCheck = v=>validCapacity(v.total,v.available);
export function connectedRoutes(){
  const r=Router();
  r.use('/connected',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  r.get('/connected/me/prescriptions',...guard,self,asyncHandler(async(req,res)=>{
    const p=await own(req); await audit(req,'connected.prescriptions_read','patient',p._id);
    const rows=await repo(req,Prescription).find({patientId:p._id,status:'issued'},{select:'rxNumber issuedAt items.medicine',sort:{issuedAt:-1},limit:100}).lean();
    ok(res,rows.map(x=>({id:String(x._id),number:x.rxNumber,issuedAt:x.issuedAt,medicines:x.items.map(i=>i.medicine)})));
  }));
  r.get('/connected/me/requests',...guard,self,validate({query:listSchema}),asyncHandler(async(req,res)=>{
    const p=await own(req); await audit(req,'connected.requests_self_read','patient',p._id);
    const result=await list(req,ConnectedRequest,{patientId:p._id},'+detailEnc'); ok(res,{...result,rows:result.rows.map(rowView)});
  }));
  r.post('/connected/me/requests',...guard,self,validate({body:requestSchema}),asyncHandler(async(req,res)=>{
    const p=await own(req); const b=req.validated.body;
    const find=()=>repo(req,ConnectedRequest).findOne({createdBy:req.auth.userId,clientRequestId:b.clientRequestId,patientId:p._id},{select:'+detailEnc'});
    let row=await find();
    if(!row){
      if(b.kind==='pharmacy' && !await repo(req,Prescription).findOne({_id:b.prescriptionId,patientId:p._id,status:'issued'})) throw notFound('Issued prescription not found');
      const detail=b.kind==='lab'?{test:b.test,collection:b.collection}:b.kind==='insurance'?{purpose:b.purpose}:{};
      await audit(req,`connected.${b.kind}_requested`,'patient',p._id);
      try{row=await repo(req,ConnectedRequest).create({patientId:p._id,createdBy:req.auth.userId,clientRequestId:b.clientRequestId,kind:b.kind,prescriptionId:b.prescriptionId,detailEnc:encryptField(JSON.stringify(detail),getEnv().FIELD_ENCRYPTION_KEY)});}
      catch(e){if(e.code!==11000)throw e;row=await find();if(!row)throw conflict('Request key already used');}
    }
    const view=rowView(row);
    if(row.kind!==b.kind || (b.kind==='lab' && (view.detail.test!==b.test || view.detail.collection!==b.collection)) || (b.kind==='pharmacy' && view.prescriptionId!==b.prescriptionId) || (b.kind==='insurance' && view.detail.purpose!==b.purpose))throw conflict('Request key already used with different details');
    ok(res,view,undefined,201);
  }));
  r.patch('/connected/me/requests/:id/cancel',...guard,self,validate({params:idParam('id')}),asyncHandler(async(req,res)=>{
    const p=await own(req);const id=req.validated.params.id;
    await audit(req,'connected.request_cancelled','connected_request',id);
    const row=await ConnectedRequest.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,patientId:p._id,status:'requested'}),{$set:{status:'cancelled',updatedBy:req.auth.userId}},{new:true,runValidators:true});
    if(!row)throw conflict('Request unavailable or no longer cancellable; contact your clinic.');ok(res,{id,status:row.status});
  }));
  r.get('/connected/staff/requests/:kind',...guard,validate({params:kindSchema,query:listSchema}),asyncHandler(async(req,res)=>{
    const {kind}=req.validated.params;access(req,kind,'read');await audit(req,`connected.${kind}_staff_read`,'organization',req.auth.organizationId);
    const result=await list(req,ConnectedRequest,{kind},'+detailEnc');
    const ids=[...new Set(result.rows.map(x=>String(x.patientId)))];
    const people=await repo(req,Patient).find({_id:{$in:ids}},{select:'firstName lastName mrn'}).lean();
    const names=new Map(people.map(p=>[String(p._id),{name:`${p.firstName} ${p.lastName}`,mrn:p.mrn}]));
    ok(res,{...result,rows:result.rows.map(x=>({...rowView(x),patient:names.get(String(x.patientId))}))});
  }));
  r.get('/connected/staff/pharmacy/:id/prescription',...guard,requirePermission('pharmacy:manage'),validate({params:idParam('id')}),asyncHandler(async(req,res)=>{
    const row=await repo(req,ConnectedRequest).findOne({_id:req.validated.params.id,kind:'pharmacy',status:{$in:['requested','confirmed']}});
    if(!row)throw notFound('Active pharmacy request not found');
    const rx=await repo(req,Prescription).findOne({_id:row.prescriptionId,patientId:row.patientId,status:'issued'},{select:'rxNumber issuedAt items'}).lean();
    if(!rx)throw notFound('Prescription no longer issued');await audit(req,'connected.pharmacy_prescription_read','prescription',rx._id);
    ok(res,{number:rx.rxNumber,issuedAt:rx.issuedAt,items:rx.items});
  }));
  r.patch('/connected/staff/requests/:id',...guard,validate({params:idParam('id'),body:z.object({kind:z.enum(KINDS),status:z.enum(STATES),expected:z.enum(STATES)}).strict()}),asyncHandler(async(req,res)=>{
    const {kind,status,expected}=req.validated.body;access(req,kind,'manage');const id=req.validated.params.id;
    if(!canTransition(expected,status))throw conflict('Invalid status change');
    const row=await repo(req,ConnectedRequest).findOne({_id:id,kind,status:expected});if(!row)throw conflict('Request changed or unavailable');
    if(kind==='pharmacy' && ['confirmed','completed'].includes(status) && !await repo(req,Prescription).findOne({_id:row.prescriptionId,patientId:row.patientId,status:'issued'}))throw conflict('Prescription no longer issued; decline request and contact clinician');
    await audit(req,`connected.${kind}_${status}`,'connected_request',id);
    const result=await ConnectedRequest.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,kind,status:expected}),{$set:{status,updatedBy:req.auth.userId}},{new:true,runValidators:true});
    if(!result)throw conflict('Request changed; refresh');ok(res,{id,status:result.status});
  }));
  r.get('/connected/me/payments',...guard,self,validate({query:listSchema}),asyncHandler(async(req,res)=>{
    const p=await own(req);await audit(req,'connected.payments_self_read','patient',p._id);
    const result=await list(req,Payment,{patientId:p._id});ok(res,{...result,rows:result.rows.map(paymentView)});
  }));
  r.get('/connected/staff/payments',...guard,requirePermission('billing:read'),validate({query:listSchema}),asyncHandler(async(req,res)=>{
    await audit(req,'connected.payments_staff_read','organization',req.auth.organizationId);
    const result=await list(req,Payment,{});
    const people=await repo(req,Patient).find({_id:{$in:[...new Set(result.rows.map(x=>String(x.patientId)))]}}).select('firstName lastName mrn').lean();
    const byId=new Map(people.map(x=>[String(x._id),x]));
    ok(res,{...result,rows:result.rows.map(x=>({...paymentView(x),patient:byId.get(String(x.patientId))?{name:`${byId.get(String(x.patientId)).firstName} ${byId.get(String(x.patientId)).lastName}`.trim(),mrn:byId.get(String(x.patientId)).mrn}:null}))});
  }));
  r.get('/connected/beds',...guard,requireAnyPermission('self:records:read','bed:read'),asyncHandler(async(req,res)=>{
    if(req.auth.roleKey==='patient')await own(req);
    const rows=await repo(req,BedCapacity).find({},{sort:{wardKey:1},limit:100}).lean();ok(res,rows.map(x=>capacityView(x)));
  }));
  r.post('/connected/beds',...guard,requirePermission('bed:manage'),validate({body:capacity.extend({ward:z.string().trim().min(2).max(80)}).strict().refine(capacityCheck,'Available cannot exceed total')}),asyncHandler(async(req,res)=>{
    const b=req.validated.body;await audit(req,'connected.bed_created','organization',req.auth.organizationId);
    let row;try{row=await repo(req,BedCapacity).create({...b,wardKey:b.ward.toLowerCase().replace(/\s+/g,' '),updatedBy:req.auth.userId});}catch(e){if(e.code===11000)throw conflict('Ward already exists');throw e;}ok(res,capacityView(row),undefined,201);
  }));
  r.patch('/connected/beds/:id',...guard,requirePermission('bed:manage'),validate({params:idParam('id'),body:capacity.extend({revision:z.number().int().min(0)}).strict().refine(capacityCheck,'Available cannot exceed total')}),asyncHandler(async(req,res)=>{
    const {total,available,revision}=req.validated.body;const id=req.validated.params.id;await audit(req,'connected.bed_updated','bed_capacity',id);
    const row=await BedCapacity.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,revision}),{$set:{total,available,updatedBy:req.auth.userId},$inc:{revision:1}},{new:true,runValidators:true});if(!row)throw conflict('Ward changed or unavailable; refresh before updating');ok(res,capacityView(row));
  }));
  return r;
}
