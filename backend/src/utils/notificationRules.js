import { createHash } from 'node:crypto';
import { indiaDay } from './preventiveRules.js';
export const DAY_MS = 86400000;
export const ROUTINE_KINDS = ['appointment','medicine','preventive','followup','report'];
const templates = {
 safety: ['Family safety check overdue','Open Family Safety to review the alert. Seeing this notification does not confirm anyone is safe.','/patient/family-safety'],
 appointment: ['Upcoming appointment','Review the appointment details and current booking status.','/patient/appointments'],
 medicine: ['Medicine reminder due','Review your prescribed schedule. Do not change or double a dose based on this reminder.','/patient/preventive'],
 preventive: ['Health reminder due','Review your planned health task.','/patient/preventive'],
 followup: ['Follow-up due','Review your clinic’s follow-up plan.','/patient/care-plan'],
 report: ['Report review recorded','Your clinic recorded a review. Open your care plan for details.','/patient/care-plan'],
};
// Stable opaque identifier for a particular occurrence, not an authorization credential.
export function makeNotice(kind, sourceId, occurrence) {
 if (!Object.hasOwn(templates,kind) || !sourceId || !Number.isFinite(+new Date(occurrence))) throw new TypeError('Invalid notice');
 const at = new Date(occurrence).toISOString();
 const [title,body,path]=templates[kind];
 return { id:createHash('sha256').update(JSON.stringify([kind,String(sourceId),at])).digest('hex'),kind,title,body,path,at,priority:kind==='safety'?'urgent':'routine' };
}
export function dueTime(day,time='00:00') {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
 const result=new Date(`${day}T${time}:00+05:30`);
 return Number.isFinite(+result)&&indiaDay(result)===day?result:null;
}
export function routineNotice(kind,row,now=new Date()) {
 let at;
 if(kind==='appointment') {
  at=new Date(row.start);
  if(row.status!=='scheduled'||row.active!==true||!['not_required','offline_due','paid'].includes(row.paymentStatus)||row.online?.requestStatus==='pending'||row.online?.requestStatus==='declined'||+at<+now||+at>+now+DAY_MS)return null;
 } else if(kind==='medicine'||kind==='preventive') {
  if(row.status!=='active'||(kind==='medicine')!==(row.kind==='medicine'))return null;
  at=dueTime(row.dueDate,row.time);
 } else if(kind==='followup') {
  if(row.status!=='pending')return null;
  at=dueTime(row.dueDate);
 } else if(kind==='report') {
  if(!row.reviewedAt)return null;
  at=new Date(row.reviewedAt);
 } else return null;
 if(!at||!Number.isFinite(+at))return null;
 if(kind!=='appointment'&&(+at>+now||+at<+now-30*DAY_MS))return null;
 return makeNotice(kind,row._id,at);
}
export function visibleNotices(rows,muted=[],readIds=new Set()) {
 const unique=new Map();
 for(const row of rows) if(row&&(row.kind==='safety'||!muted.includes(row.kind)))unique.set(row.id,{...row,read:readIds.has(row.id)});
 return [...unique.values()].sort((a,b)=>Number(b.kind==='safety')-Number(a.kind==='safety')||Number(a.read)-Number(b.read)||b.at.localeCompare(a.at)||a.id.localeCompare(b.id));
}
