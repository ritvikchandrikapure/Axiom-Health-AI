import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission,requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Appointment,Payment,Patient,Membership,User,DoctorProfile,OrganizationBranch,ServiceFeedback,OperationalResource,BedCapacity,ConnectedRequest } from '../models/index.js';
import { tenantRepo,scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler,ok } from '../utils/http.js';
import { forbidden,notFound,conflict } from '../utils/httpErrors.js';
import { objectId,idParam } from '../validators/common.js';
import { encryptField,decryptField } from '../utils/crypto.js';
import { getEnv } from '../config/env.js';
import { recordAudit } from '../services/audit.service.js';
import { capacityView } from '../utils/connectedRules.js';
import { TICKET_KINDS,TICKET_CATEGORIES,TICKET_STATES,RESOURCE_TYPES,RESOURCE_STATES,ticketTransition,resourceTransition,reportWindow,summarizeAppointments,summarizePayments } from '../utils/adminRules.js';
const guard=[authenticate,requireTenant];
const read=requirePermission('operations:read');
const manage=requirePermission('operations:manage');
const feedback=requirePermission('operations:feedback');
const self=requirePermission('self:records:read');
const repo=(req,model)=>tenantRepo(model,req.auth.organizationId);
const key=()=>getEnv().FIELD_ENCRYPTION_KEY;
const audit=(req,action,type,id,category='admin')=>recordAudit({ctx:callerContext(req),auth:req.auth,action,resourceType:type,resourceId:id,category,strict:true});
const pageQuery=z.object({page:z.coerce.number().int().min(1).max(1000).default(1)}).strict();
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1);
const text=(max)=>z.string().trim().min(1).max(max);
const code=(max)=>z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]+$/).min(2).max(max);
const ticketBody=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('feedback'),category:z.enum(TICKET_CATEGORIES),rating:z.number().int().min(1).max(5),message:text(1000),consent:z.literal(true),clientRequestId:z.string().uuid()}).strict(),
  z.object({kind:z.literal('complaint'),category:z.enum(TICKET_CATEGORIES),message:text(1000),consent:z.literal(true),clientRequestId:z.string().uuid()}).strict(),
]);
async function own(req){if(req.auth.roleKey!=='patient')throw forbidden();const p=await repo(req,Patient).findOne({userId:req.auth.userId,status:'active'},{select:'_id'});if(!p)throw notFound('No active patient record');return p;}
function ticketView(r){return {id:String(r._id),kind:r.kind,category:r.category,rating:r.rating,message:decryptField(r.messageEnc,key()),reply:r.replyEnc?decryptField(r.replyEnc,key()):null,status:r.status,revision:r.revision,createdAt:r.createdAt,updatedAt:r.updatedAt};}
function assetView(r){return {id:String(r._id),assetCode:r.assetCode,name:r.name,kind:r.kind,department:r.department,branchId:r.branchId?String(r.branchId):null,status:r.status,revision:r.revision,updatedAt:r.updatedAt};}
async function page(req,model,filter,select,view){const p=req.validated.query.page;const rows=await repo(req,model).find(filter,{select,sort:{createdAt:-1,_id:-1},skip:(p-1)*25,limit:26}).lean();return {rows:rows.slice(0,25).map(view),page:p,hasMore:rows.length>25};}
const agg=(req,model,filter,stages)=>model.aggregate([{$match:{organizationId:new mongoose.Types.ObjectId(req.auth.organizationId),...filter}},...stages]).option({maxTimeMS:10000});
const counts=rows=>Object.fromEntries(rows.map(r=>[r._id,r.count]));
export function administrationRoutes(){
  const r=Router();
  r.use('/administration',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  r.get('/administration/overview',...guard,read,validate({query:z.object({days:z.coerce.number().refine(n=>[7,30,90].includes(n)).default(30)}).strict()}),asyncHandler(async(req,res)=>{
    const days=req.validated.query.days;const {from,to}=reportWindow(days);const date={$gte:from,$lt:to};
    const group={$group:{_id:'$status',count:{$sum:1}}};
    await audit(req,'operations.overview_read','organization',req.auth.organizationId,'phi');
    const [appt,visits,profiles,staff,requests,assets,wards,ratings,tickets,branches]=await Promise.all([
      agg(req,Appointment,{start:date},[group]),
      agg(req,Appointment,{start:date},[{$group:{_id:'$doctorUserId',total:{$sum:1},completed:{$sum:{$cond:[{$eq:['$status','completed']},1,0]}}}}]),
      repo(req,DoctorProfile).find({},{select:'userId specialty'}).lean(),
      agg(req,Membership,{status:'active',roleKey:{$ne:'patient'}},[{$group:{_id:'$roleKey',count:{$sum:1}}}]),
      agg(req,ConnectedRequest,{status:{$in:['requested','confirmed']}},[{$group:{_id:'$kind',count:{$sum:1}}}]),
      agg(req,OperationalResource,{},[group]),
      repo(req,BedCapacity).find({},{select:'total available updatedAt ward revision',sort:{wardKey:1},limit:100}).lean(),
      agg(req,ServiceFeedback,{kind:'feedback',createdAt:date},[{$group:{_id:null,count:{$sum:1},average:{$avg:'$rating'}}}]),
      agg(req,ServiceFeedback,{status:{$in:['submitted','in_review']}},[{$group:{_id:'$kind',count:{$sum:1}}}]),
      repo(req,OrganizationBranch).count({status:'active'}),
    ]);
    const specialties=new Map(profiles.map(p=>[String(p.userId),(p.specialty||'Unspecified').trim()||'Unspecified']));const department=new Map();
    for(const v of visits){const name=specialties.get(String(v._id))||'Unspecified';const d=department.get(name)||{name,total:0,completed:0};d.total+=v.total;d.completed+=v.completed;department.set(name,d);}
    // Resolve names only for doctors with an active membership in this tenant. Historical visits
    // for deleted or departed staff contribute to aggregate workload but not a named staff row.
    const memberRows=await repo(req,Membership).find({status:'active',roleKey:{$in:['doctor','clinic_owner_doctor']},userId:{$in:visits.map(v=>v._id)}},{select:'userId'}).lean();
    const people=await User.find({_id:{$in:memberRows.map(m=>m.userId)},status:'active'}).select('firstName lastName').lean();
    const names=new Map(people.map(p=>[String(p._id),`${p.firstName} ${p.lastName}`]));
    const doctors=visits.filter(v=>names.has(String(v._id))).map(v=>({id:String(v._id),name:names.get(String(v._id)),specialty:specialties.get(String(v._id))||'Unspecified',total:v.total,completed:v.completed})).sort((a,b)=>a.name.localeCompare(b.name));
    let payments=null;
    if(req.auth.permissions.has('billing:read')){
      const rows=await agg(req,Payment,{$or:[{status:'paid',paidAt:date},{status:'refunded',refundedAt:date}]},[{$group:{_id:{provider:'$provider',status:'$status'},amount:{$sum:'$amountMinor'}}}]);payments=summarizePayments(rows);
    }
    ok(res,{days,from,to,appointments:summarizeAppointments(appt),doctors,departments:[...department.values()].sort((a,b)=>a.name.localeCompare(b.name)),staff:counts(staff),requests:counts(requests),assets:counts(assets),wards:wards.map(w=>capacityView(w)),ratings:ratings[0]?{count:ratings[0].count,average:Math.round(ratings[0].average*10)/10}:{count:0,average:null},tickets:counts(tickets),branches,payments});
  }));
  r.get('/administration/me/feedback',...guard,self,validate({query:pageQuery}),asyncHandler(async(req,res)=>{const p=await own(req);await audit(req,'operations.feedback_self_read','patient',p._id,'phi');ok(res,await page(req,ServiceFeedback,{patientId:p._id},'+messageEnc +replyEnc',ticketView));}));
  r.post('/administration/me/feedback',...guard,self,validate({body:ticketBody}),asyncHandler(async(req,res)=>{
    const p=await own(req),b=req.validated.body;const lookup=()=>repo(req,ServiceFeedback).findOne({patientId:p._id,submittedBy:req.auth.userId,clientRequestId:b.clientRequestId},{select:'+messageEnc +replyEnc'});let row=await lookup();
    if(!row){await audit(req,'operations.feedback_submitted','patient',p._id,'phi');try{row=await repo(req,ServiceFeedback).create({patientId:p._id,submittedBy:req.auth.userId,clientRequestId:b.clientRequestId,kind:b.kind,category:b.category,rating:b.rating,messageEnc:encryptField(b.message,key())});}catch(e){if(e.code!==11000)throw e;row=await lookup();if(!row)throw conflict('Request key already used');}}
    const view=ticketView(row);if(view.kind!==b.kind||view.category!==b.category||view.rating!==b.rating||view.message!==b.message)throw conflict('Request key already used with other details');ok(res,view,undefined,201);
  }));
  r.get('/administration/feedback',...guard,feedback,validate({query:pageQuery}),asyncHandler(async(req,res)=>{await audit(req,'operations.feedback_staff_read','organization',req.auth.organizationId,'phi');ok(res,await page(req,ServiceFeedback,{},'+messageEnc +replyEnc',ticketView));}));
  r.patch('/administration/feedback/:id',...guard,feedback,validate({params:idParam('id'),body:z.object({expected:z.enum(TICKET_STATES),status:z.enum(TICKET_STATES),revision,reply:text(1000).optional()}).strict()}),asyncHandler(async(req,res)=>{
    const {expected,status,revision,reply}=req.validated.body,id=req.validated.params.id;if(!ticketTransition(expected,status)|| (status==='resolved'&&!reply))throw conflict('Review first; resolution requires a reply');
    await audit(req,'operations.feedback_updated','service_feedback',id,'phi');const row=await ServiceFeedback.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,status:expected,revision}),{$set:{status,updatedBy:req.auth.userId,...(reply?{replyEnc:encryptField(reply,key())}:{}),...(status==='resolved'?{resolvedAt:new Date()}: {})},$inc:{revision:1}},{new:true,runValidators:true});if(!row)throw conflict('Ticket changed or unavailable; refresh');ok(res,{id,status:row.status,revision:row.revision});
  }));
  r.get('/administration/branches',...guard,read,validate({query:pageQuery}),asyncHandler(async(req,res)=>{ok(res,await page(req,OrganizationBranch,{},'name code status isMain',x=>({id:String(x._id),name:x.name,code:x.code,status:x.status,isMain:x.isMain})));}));
  r.post('/administration/branches',...guard,manage,requirePermission('organization:update'),validate({body:z.object({name:z.string().trim().min(2).max(120),code:code(20)}).strict()}),asyncHandler(async(req,res)=>{const b=req.validated.body;await audit(req,'operations.branch_created','organization',req.auth.organizationId);try{const row=await repo(req,OrganizationBranch).create({...b,timezone:req.auth.organization.timezone||'Asia/Kolkata'});ok(res,{id:String(row._id)},undefined,201);}catch(e){if(e.code===11000)throw conflict('Branch code already exists');throw e;}}));
  r.get('/administration/resources',...guard,read,validate({query:pageQuery}),asyncHandler(async(req,res)=>{ok(res,await page(req,OperationalResource,{},undefined,assetView));}));
  r.post('/administration/resources',...guard,manage,validate({body:z.object({assetCode:code(40),name:text(100),kind:z.enum(RESOURCE_TYPES),department:text(80),branchId:objectId.optional()}).strict()}),asyncHandler(async(req,res)=>{const b=req.validated.body;if(b.branchId&&!await repo(req,OrganizationBranch).findOne({_id:b.branchId,status:'active'}))throw notFound('Active branch not found');await audit(req,'operations.resource_created','organization',req.auth.organizationId);try{const row=await repo(req,OperationalResource).create({...b,updatedBy:req.auth.userId});ok(res,assetView(row),undefined,201);}catch(e){if(e.code===11000)throw conflict('Asset code already exists');throw e;}}));
  r.patch('/administration/resources/:id',...guard,manage,validate({params:idParam('id'),body:z.object({expected:z.enum(RESOURCE_STATES),status:z.enum(RESOURCE_STATES),revision}).strict()}),asyncHandler(async(req,res)=>{const {expected,status,revision}=req.validated.body,id=req.validated.params.id;if(!resourceTransition(expected,status))throw conflict('Invalid resource status change');await audit(req,'operations.resource_updated','operational_resource',id);const row=await OperationalResource.findOneAndUpdate(scopeFilter(req.auth.organizationId,{_id:id,status:expected,revision}),{$set:{status,updatedBy:req.auth.userId},$inc:{revision:1}},{new:true,runValidators:true});if(!row)throw conflict('Resource changed or unavailable; refresh');ok(res,assetView(row));}));
  return r;
}
