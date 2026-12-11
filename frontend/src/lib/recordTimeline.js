// Patient history endpoint paginates each category independently. The timeline represents only the loaded page.
export const TIMELINE_TYPES = [
 ['visits','Visit','visitDate'],['prescriptions','Prescription','issuedAt'],['documents','Report','createdAt'],['appointments','Appointment','start'],['messages','Consultation chat','createdAt'],['payments','Payment','paidAt'],['followups','Follow-up','createdAt']
];
export function recordTimeline(data={}) {
 return TIMELINE_TYPES.flatMap(([type,label,dateKey])=>(data[type]||[]).map((row,index)=>{
  const raw=row[dateKey]||row.createdAt||null;
  const ms=raw===null?NaN:Date.parse(raw);
  return {key:`${type}:${row.id||row._id||index}`,type,label,date:Number.isFinite(ms)?new Date(ms).toISOString():null,ms:Number.isFinite(ms)?ms:-Infinity,row};
 })).sort((a,b)=>b.ms===a.ms?a.key.localeCompare(b.key):b.ms-a.ms);
}
export const hasTimelineNext = data => Number.isFinite(data?.limit) && data.limit>0 && TIMELINE_TYPES.some(([type])=>(data[type]?.length||0)>=data.limit);
