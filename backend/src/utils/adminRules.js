export const TICKET_KINDS=['feedback','complaint'];
export const TICKET_CATEGORIES=['waiting','communication','booking','billing','facilities','other'];
export const TICKET_STATES=['submitted','in_review','resolved'];
export const RESOURCE_TYPES=['equipment','facility','nonclinical_supply'];
export const RESOURCE_STATES=['available','maintenance','unavailable','retired'];
export const ticketTransition=(from,to)=>(from==='submitted'&&to==='in_review')||(from==='in_review'&&to==='resolved');
export const resourceTransition=(from,to)=>RESOURCE_STATES.includes(from)&&RESOURCE_STATES.includes(to)&&from!=='retired'&&from!==to;
export function reportWindow(days,now=new Date()){
  if(![7,30,90].includes(days)||!Number.isFinite(now.getTime()))throw new RangeError('Invalid reporting window');
  // Rolling elapsed time, not local calendar days.
  return {from:new Date(now.getTime()-days*86400000),to:new Date(now)};
}
export function summarizeAppointments(rows){
  const counts={scheduled:0,checked_in:0,completed:0,cancelled:0,no_show:0};
  for(const r of rows)if(Object.hasOwn(counts,r._id))counts[r._id]+=r.count;
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const final=counts.completed+counts.no_show;
  return {total,counts,noShowRate:final?Math.round(counts.no_show/final*1000)/10:null};
}
export function summarizePayments(rows){
  const out={offlinePaidMinor:0,demoPaidMinor:0,offlineRefundedMinor:0,demoRefundedMinor:0};
  for(const r of rows){const {provider,status} = r._id||{};if(['offline','demo'].includes(provider)&&['paid','refunded'].includes(status))out[`${provider}${status==='paid'?'Paid':'Refunded'}Minor`]+=r.amount;}
  return out;
}
