export const TASK_KINDS = ['medicine','vaccination','checkup','monitoring'];
export const OUTCOMES = ['done','skipped'];
export const INDIA_TZ = 'Asia/Kolkata';
export function indiaDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:INDIA_TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part = t=>parts.find(p=>p.type===t).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function nextDay(day) { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate()+1); return d.toISOString().slice(0,10); }
export function taskState(task, today) {
  if(task.status!=='active')return task.status;
  return task.dueDate<today?'overdue':task.dueDate===today?'today':'upcoming';
}
// Never instruct a patient to catch up missed medication. Daily logs are today's self-report only.
export function outcomeUpdate(task, outcome, today, now = new Date()) {
  if(task.status!=='active'||task.dueDate>today||!OUTCOMES.includes(outcome))return null;
  const daily=task.repeat==='daily';
  return {status:daily?'active':outcome,dueDate:daily?nextDay(today):task.dueDate,event:{day:daily?today:task.dueDate,outcome,recordedAt:now}};
}
export function validReading(r) {
  const numeric=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
  if(r.kind==='bp')return Number.isInteger(r.systolic)&&Number.isInteger(r.diastolic)&&numeric(r.systolic,1,500)&&numeric(r.diastolic,1,500)&&r.systolic>=r.diastolic;
  if(r.kind==='glucose')return numeric(r.value,0,2000)&&['fasting','after_meal','other'].includes(r.context);
  if(r.kind==='weight')return numeric(r.value,0.1,1000);
  if(r.kind==='steps')return Number.isInteger(r.value)&&numeric(r.value,0,200000);
  return false;
}
export function adultOn(dob,today) {
  if(!dob)return false; const d=new Date(dob); if(!Number.isFinite(+d))return false;
  const [y,m,day]=today.split('-').map(Number);
  return y-d.getUTCFullYear()-(m<d.getUTCMonth()+1||(m===d.getUTCMonth()+1&&day<d.getUTCDate())?1:0)>=18;
}
export function canShare(grant,ownerId,recipientId,now=new Date()) {
  return grant.status==='active'&&String(grant.ownerUserId)===String(ownerId)&&String(grant.recipientUserId)===String(recipientId)&&String(ownerId)!==String(recipientId)&&new Date(grant.expiresAt)>now;
}
