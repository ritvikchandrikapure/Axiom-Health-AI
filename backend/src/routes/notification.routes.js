import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requireTenant,requirePermission } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { callerContext } from '../middleware/requestContext.js';
import { Patient,Appointment,PreventiveTask,FollowUp,MedicalDocument,SafetyCheck,NotificationReceipt,NotificationPreference } from '../models/index.js';
import { tenantRepo,scopeFilter } from '../utils/tenantScope.js';
import { asyncHandler,ok } from '../utils/http.js';
import { forbidden,notFound } from '../utils/httpErrors.js';
import { recordAudit } from '../services/audit.service.js';
import { eligible,grantFor } from '../services/familySafetyAccess.js';
import { indiaDay } from '../utils/preventiveRules.js';
import { DAY_MS,ROUTINE_KINDS,makeNotice,routineNotice,visibleNotices } from '../utils/notificationRules.js';
const guard=[authenticate,requireTenant,requirePermission('self:records:read')];
const repo=(req,model)=>tenantRepo(model,req.auth.organizationId);
const scoped=(req,filter)=>scopeFilter(req.auth.organizationId,filter);
const audit=(req,action)=>recordAudit({ctx:callerContext(req),auth:req.auth,action:`notification.${action}`,resourceType:'notification',category:'phi',strict:true});
async function own(req){
 if(req.auth.roleKey!=='patient')throw forbidden();
 const p=await repo(req,Patient).findOne({userId:req.auth.userId,status:'active'},{select:'_id'}).lean();
 if(!p)throw forbidden('Active patient record required');return p._id;
}
async function collect(req,patientId,now){
 const userId=req.auth.userId,today=indiaDay(now),since=new Date(+now-30*DAY_MS),daySince=indiaDay(since);
 const canAppointments=req.auth.permissions.has('self:appointments:manage');
 const [appointments,medicine,preventive,followups,reports,safety,preference]=await Promise.all([
  canAppointments?repo(req,Appointment).find({patientId,status:'scheduled',active:true,start:{$gte:now,$lte:new Date(+now+DAY_MS)},paymentStatus:{$in:['not_required','offline_due','paid']},'online.requestStatus':{$nin:['pending','declined']}},{select:'start status active paymentStatus online.requestStatus',sort:{start:1},limit:30}).lean():[],
  repo(req,PreventiveTask).find({patientId,status:'active',kind:'medicine',dueDate:{$gte:daySince,$lte:today}},{select:'kind status dueDate time',sort:{dueDate:-1,time:-1},limit:50}).lean(),
  repo(req,PreventiveTask).find({patientId,status:'active',kind:{$ne:'medicine'},dueDate:{$gte:daySince,$lte:today}},{select:'kind status dueDate time',sort:{dueDate:-1,time:-1},limit:50}).lean(),
  repo(req,FollowUp).find({patientId,status:'pending',dueDate:{$gte:daySince,$lte:today}},{select:'status dueDate',sort:{dueDate:-1},limit:30}).lean(),
  repo(req,MedicalDocument).find({patientId,reviewedAt:{$gte:since,$lte:now}},{select:'reviewedAt',sort:{reviewedAt:-1},limit:30}).lean(),
  repo(req,SafetyCheck).find({recipientUserId:userId,expiresAt:{$gt:now},dueAt:{$lte:now},closedAt:{$exists:false}},{select:'ownerUserId recipientUserId grantId dueAt expiresAt',sort:{dueAt:-1},limit:50}).lean(),
  repo(req,NotificationPreference).findOne({userId},{select:'muted'}).lean(),
 ]);
 const rows=[...appointments.map(r=>routineNotice('appointment',r,now)),...medicine.map(r=>routineNotice('medicine',r,now)),...preventive.map(r=>routineNotice('preventive',r,now)),...followups.map(r=>routineNotice('followup',r,now)),...reports.map(r=>routineNotice('report',r,now))].filter(Boolean);
 // Same adult, verified-account and active-grant checks as Family Safety. Never copy alias/location into inbox.
 if(safety.length&&await eligible(req,userId)) for(const row of safety){
  const fresh=await repo(req,SafetyCheck).findOne({_id:row._id,recipientUserId:userId,dueAt:{$lte:now},expiresAt:{$gt:new Date()},closedAt:{$exists:false}},{select:'ownerUserId recipientUserId grantId dueAt expiresAt'}).lean();
  if(fresh&&await grantFor(req,fresh,new Date())) rows.push(makeNotice('safety',fresh._id,fresh.dueAt));
 }
 const receipts=await repo(req,NotificationReceipt).find({userId,eventId:{$in:rows.map(r=>r.id)},expiresAt:{$gt:now}},{select:'eventId'}).lean();
 const muted=preference?.muted||[];
 const notices=visibleNotices(rows,muted,new Set(receipts.map(r=>r.eventId)));
 return {rows:notices,muted,unread:notices.filter(r=>!r.read).length,serverNow:now,delivery:'in_app_only'};
}
export function notificationRoutes(){
 const r=Router();r.use('/notifications',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.get('/notifications',...guard,asyncHandler(async(req,res)=>{const p=await own(req);await audit(req,'inbox_read');ok(res,await collect(req,p,new Date()));}));
 r.patch('/notifications/preferences',...guard,validate({body:z.object({muted:z.array(z.enum(ROUTINE_KINDS)).max(ROUTINE_KINDS.length)}).strict()}),asyncHandler(async(req,res)=>{
  await own(req);const muted=[...new Set(req.validated.body.muted)],userId=req.auth.userId;
  await audit(req,'preferences_updated');
  // Explicit tenant fields are needed on insert because scoped filters use $and.
  try{await NotificationPreference.updateOne(scoped(req,{userId}),{$set:{muted},$setOnInsert:{organizationId:req.auth.organizationId,userId}},{upsert:true,runValidators:true});}catch(e){if(e.code!==11000)throw e;await NotificationPreference.updateOne(scoped(req,{userId}),{$set:{muted}},{runValidators:true});}
  ok(res,{muted});
 }));
 r.patch('/notifications/:id/read',...guard,validate({params:z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).strict()}),asyncHandler(async(req,res)=>{
  const p=await own(req),now=new Date(),userId=req.auth.userId,eventId=req.validated.params.id;
  const inbox=await collect(req,p,now);if(!inbox.rows.some(r=>r.id===eventId))throw notFound('Notification no longer available');
  await audit(req,'marked_read');
  try{await NotificationReceipt.updateOne(scoped(req,{userId,eventId}),{$setOnInsert:{organizationId:req.auth.organizationId,userId,eventId,readAt:now,expiresAt:new Date(+now+32*DAY_MS)}},{upsert:true,runValidators:true});}catch(e){if(e.code!==11000)throw e;}
  ok(res,{id:eventId,read:true});
 }));
 return r;
}
