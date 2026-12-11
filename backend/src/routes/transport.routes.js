import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Patient, TransportProvider, TransportRequest } from '../models/index.js';
import { tenantRepo, scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler, ok } from '../utils/http.js';
import { notFound, conflict, forbidden } from '../utils/httpErrors.js';
import { idParam, objectId, phone } from '../validators/common.js';
import { getEnv } from '../config/env.js';
import { encryptField, decryptField } from '../utils/crypto.js';
import { recordAudit } from '../services/audit.service.js';
import { TRANSPORT_STATES, PROVIDER_STATES, TRANSPORT_TTL_MS, canAdvanceTransport, providerAvailability, requiresProvider, sameTransportPayload } from '../utils/transportRules.js';
const repo=(req,model)=>tenantRepo(model,req.auth.organizationId);
const guard=[authenticate,requireTenant];
const self=requirePermission('self:records:read'), staff=requirePermission('emergency:review'), admin=requirePermission('emergency:review','operations:manage');
const audit=(req,action,id)=>recordAudit({ctx:callerContext(req),auth:req.auth,action,resourceType:'transport',resourceId:id,category:'phi',strict:true});
const enc=v=>encryptField(JSON.stringify(v),getEnv().FIELD_ENCRYPTION_KEY);
const dec=v=>JSON.parse(decryptField(v,getEnv().FIELD_ENCRYPTION_KEY));
const active=()=>({expiresAt:{$gt:new Date()}});
const own=async req=>{if(req.auth.roleKey!=='patient')throw forbidden();const p=await repo(req,Patient).findOne({userId:req.auth.userId,status:'active'},{select:'_id'});if(!p)throw notFound('No active patient record');return p;};
const providerView=p=>({id:String(p._id),name:p.name,phone:p.phone,reference:p.reference,active:p.active,availability:providerAvailability(p),availabilityAt:p.availabilityAt,revision:p.revision});
const view=r=>({id:String(r._id),status:r.status,revision:r.revision,createdAt:r.createdAt,updatedAt:r.updatedAt,expiresAt:r.expiresAt,detail:dec(r.detailEnc),provider:r.providerSnapshotEnc?dec(r.providerSnapshotEnc):null,history:r.history.map(({status,at})=>({status,at}))});
const page=z.object({page:z.coerce.number().int().min(1).max(1000).default(1)}).strict();
const list=async(req,filter,staffView=false)=>{const n=req.validated.query.page;const rows=await repo(req,TransportRequest).find({...filter,...active()},{select:'+detailEnc +providerSnapshotEnc',sort:{createdAt:-1,_id:-1},skip:(n-1)*25,limit:26}).lean();const visible=rows.slice(0,25); const people=staffView && req.auth.permissions.has('patient:read') ? await repo(req,Patient).find({_id:{$in:visible.map(r=>r.patientId)},status:'active'},{select:'firstName lastName mrn'}).lean():[]; const names=new Map(people.map(p=>[String(p._id),{name:[p.firstName,p.lastName].join(' '),mrn:p.mrn}]));return {rows:visible.map(r=>({...view(r),...(staffView?{patient:names.get(String(r.patientId))}: {})})),page:n,hasMore:rows.length>25};};
const request=z.object({clientRequestId:z.string().uuid(),pickup:z.string().trim().min(3).max(200),destination:z.string().trim().min(3).max(200),consent:z.literal(true),nonUrgent:z.literal(true)}).strict();
const providerSchema=z.object({name:z.string().trim().min(2).max(100),phone,reference:z.string().trim().min(3).max(120),attested:z.literal(true)}).strict();
const transition=z.object({status:z.enum(TRANSPORT_STATES),revision:z.number().int().min(0),providerId:objectId.optional(),confirmed:z.literal(true)}).strict();
export function transportRoutes(){
 const r=Router();r.use('/transport',(_q,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.get('/transport/me',...guard,self,validate({query:page}),asyncHandler(async(req,res)=>{const p=await own(req);await audit(req,'transport.self_read',p._id);ok(res,await list(req,{patientId:p._id,ownerUserId:req.auth.userId}));}));
 r.post('/transport/me',...guard,self,validate({body:request}),asyncHandler(async(req,res)=>{
   const p=await own(req),{clientRequestId,pickup,destination}=req.validated.body,details={pickup,destination};
   const find=()=>repo(req,TransportRequest).findOne({patientId:p._id,ownerUserId:req.auth.userId,clientRequestId,...active()},{select:'+detailEnc +providerSnapshotEnc'});
   let row=await find();if(!row){await audit(req,'transport.requested',p._id);try{row=await repo(req,TransportRequest).create({patientId:p._id,ownerUserId:req.auth.userId,clientRequestId,detailEnc:enc(details),history:[{status:'requested',at:new Date(),by:req.auth.userId}],expiresAt:new Date(Date.now()+TRANSPORT_TTL_MS)});}catch(e){if(e.code!==11000)throw e;row=await find();if(!row)throw conflict('Request key already used');}}
   if(!sameTransportPayload(dec(row.detailEnc),details))throw conflict('Request key already used with different details');ok(res,view(row),undefined,201);
 }));
 r.patch('/transport/me/:id/cancel',...guard,self,validate({params:idParam('id'),body:z.object({revision:z.number().int().min(0)}).strict()}),asyncHandler(async(req,res)=>{
   const p=await own(req),id=req.validated.params.id;await audit(req,'transport.patient_cancel',id);
   const row=await TransportRequest.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,patientId:p._id,ownerUserId:req.auth.userId,status:{$in:['requested','reviewed']},revision:req.validated.body.revision,...active()}),{$set:{status:'cancelled'},$inc:{revision:1},$push:{history:{status:'cancelled',at:new Date(),by:req.auth.userId}}},{new:true,runValidators:true});if(!row)throw conflict('Request changed or cannot be cancelled online. Contact the clinic.');ok(res,{id,status:row.status});
 }));
 r.get('/transport/staff',...guard,staff,validate({query:page}),asyncHandler(async(req,res)=>{await audit(req,'transport.staff_read',req.auth.organizationId);ok(res,await list(req,{},true));}));
 r.get('/transport/providers',...guard,staff,asyncHandler(async(req,res)=>{await audit(req,'transport.providers_read',req.auth.organizationId);const rows=await repo(req,TransportProvider).find({},{sort:{createdAt:-1},limit:100}).lean();ok(res,rows.map(providerView));}));
 r.post('/transport/providers',...guard,admin,validate({body:providerSchema}),asyncHandler(async(req,res)=>{const {name,phone,reference}=req.validated.body;await audit(req,'transport.provider_registered',req.auth.organizationId);const row=await repo(req,TransportProvider).create({name,phone,reference,updatedBy:req.auth.userId});ok(res,providerView(row),undefined,201);}));
 r.patch('/transport/providers/:id',...guard,admin,validate({params:idParam('id'),body:z.object({active:z.boolean(),availability:z.enum(PROVIDER_STATES),revision:z.number().int().min(0)}).strict()}),asyncHandler(async(req,res)=>{const id=req.validated.params.id,b=req.validated.body;await audit(req,'transport.provider_updated',id);const row=await TransportProvider.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,revision:b.revision}),{$set:{active:b.active,availability:b.active?b.availability:'unknown',availabilityAt:new Date(),updatedBy:req.auth.userId},$inc:{revision:1}},{new:true,runValidators:true});if(!row)throw conflict('Provider changed; refresh');ok(res,providerView(row));}));
 r.patch('/transport/staff/:id/status',...guard,staff,validate({params:idParam('id'),body:transition}),asyncHandler(async(req,res)=>{
   const id=req.validated.params.id,b=req.validated.body;const row=await repo(req,TransportRequest).findOne({_id:id,...active()});if(!row)throw notFound('Request unavailable');
   if(row.revision!==b.revision||!canAdvanceTransport(row.status,b.status,'staff'))throw conflict('Invalid or stale transition');
   const set={status:b.status};if(requiresProvider(b.status)){if(!b.providerId)throw conflict('Select a registered provider');const p=await repo(req,TransportProvider).findOne({_id:b.providerId,active:true});if(!p)throw conflict('Provider unavailable');set.providerId=p._id;set.providerSnapshotEnc=enc({name:p.name,phone:p.phone});}else if(b.providerId)throw conflict('Provider can only be selected at confirmation');
   await audit(req,`transport.${b.status}`,id);const updated=await TransportRequest.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,status:row.status,revision:b.revision,...active()}),{$set:set,$inc:{revision:1},$push:{history:{status:b.status,at:new Date(),by:req.auth.userId}}},{new:true,runValidators:true});if(!updated)throw conflict('Request changed; refresh');ok(res,{id,status:updated.status});
 }));
 return r;
}
