import { useEffect,useRef,useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell,CalendarDays,HeartPulse,FileText,Pill,ClipboardCheck,ShieldAlert } from 'lucide-react';
import { Button,Card,CardHeader,CardBody,Checkbox,PageHeader } from '../../components/ui/index.js';
import { useVisiblePolling } from '../../hooks/useVisiblePolling.js';
import { useAsync } from '../../hooks/useAsync.js';
import { api,unwrap,getErrorMessage, sharedGet } from '../../lib/api.js';
const types={appointment:['Appointments',CalendarDays],medicine:['Medicine reminders',Pill],preventive:['Health reminders',HeartPulse],followup:['Follow-ups',ClipboardCheck],report:['Report reviews',FileText],safety:['Family safety',ShieldAlert]};
const fmt=value=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const load=async()=>unwrap(await sharedGet('/notifications'));
export default function NotificationsPage(){
 const inbox=useAsync(load,[]);
 const [filter,setFilter]=useState('all'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const lock=useRef(false),[localEnabled,setLocalEnabled]=useState(false),known=useRef(null);
 const [localStatus,setLocalStatus]=useState('');
 useVisiblePolling(inbox.poll,30000,{canPoll:()=>!lock.current});
 useEffect(()=>{
  if(!localEnabled||inbox.error||inbox.loading||!inbox.data)return;
  const current=new Set(inbox.data.rows.map(r=>r.id));
  const fresh=known.current&&inbox.data.rows.some(r=>!r.read&&!known.current.has(r.id));
  known.current=current;
  if(fresh&&typeof Notification!=='undefined'&&Notification.permission==='granted'&&document.visibilityState==='visible'){
   try{const n=new Notification('AXIOM HealthAI',{body:'New activity is available. Open your signed-in website to review.',tag:'axiom-activity'});setTimeout(()=>n.close(),5000);}
   catch{setLocalEnabled(false);setLocalStatus('This device cannot show page-only notifications. The in-app inbox is still available.');}
  }
 },[inbox.data,inbox.loading,inbox.error,localEnabled]);
 async function enableLocal(){
  if(typeof Notification==='undefined'||!window.isSecureContext){setLocalStatus('Browser notifications are unsupported here. Use HTTPS and a supported browser.');return;}
  try{const permission=await Notification.requestPermission();if(permission!=='granted'){setLocalStatus('Permission not granted. In-app inbox remains available.');return;}known.current=new Set((inbox.data?.rows||[]).map(r=>r.id));setLocalEnabled(true);setLocalStatus('Enabled for this open, visible inbox only. Not background push.');}catch{setLocalStatus('Browser permission request failed.');}
 }
 async function mutate(fn,text){if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn();setMessage(text);await inbox.refetch();}catch(e){setError(getErrorMessage(e,'Change not confirmed. Refresh and retry.'));}finally{lock.current=false;setBusy(false);}}
 const rows=inbox.error?[]:(inbox.data?.rows||[]).filter(r=>filter==='all'||(filter==='unread'?!r.read:r.kind===filter));
 const muted=inbox.data?.muted||[];
 return <div className="space-y-5 min-w-0"><PageHeader title="Notifications" description="Your clinic updates, reminders and family safety alerts in one place."/>
 <section className="rounded-xl border border-red-300 p-4 space-y-2"><p className="font-semibold text-danger">Not an emergency dispatch or monitoring service</p><p className="text-sm">Alerts appear only while this site is open. For immediate danger call <a className="underline font-semibold" href="tel:112">112</a>.</p><Link className="text-brand underline text-sm" to="/patient/family-safety">Open family safety</Link></section>
 <Card><CardHeader title="Notification inbox" action={<Button variant="secondary" onClick={inbox.refetch} disabled={busy||inbox.loading}>Refresh</Button>}/><CardBody className="space-y-4">
 {inbox.error&&<p role="alert" className="text-danger text-sm">{inbox.error} Inbox unavailable. Retry; no alert status can be confirmed.</p>}{error&&<p role="alert" className="text-danger text-sm">{error}</p>}{message&&<p role="status" className="text-sm text-ink-muted">{message}</p>}
 {!inbox.error&&inbox.data&&<div className="flex flex-wrap gap-3 items-center text-sm"><span className="font-semibold">{inbox.data.unread} unread</span><span className="text-ink-muted">Last successful refresh: {fmt(inbox.data.serverNow)} IST</span></div>}
 {inbox.loading&&<p role="status" className="text-sm text-ink-muted">Refreshing inbox…</p>}
 <label className="block text-sm font-medium">Filter <select className="mt-1 block w-full sm:w-64 rounded-lg border border-line bg-surface p-2" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All updates</option><option value="unread">Unread</option>{Object.entries(types).map(([k,[label]])=><option key={k} value={k}>{label}</option>)}</select></label>
 {!inbox.loading&&!inbox.error&&rows.length===0&&<p className="rounded-lg border border-line p-4 text-sm text-ink-muted">No matching updates. This does not confirm that anyone is safe or that there are no pending clinical tasks.</p>}
 {rows.map(row=>{const Icon=types[row.kind]?.[1]||Bell;return <article key={row.id} className={`rounded-xl border p-4 space-y-3 ${row.kind==='safety'?'border-red-300':'border-line'}`}><div className="flex items-start gap-3"><Icon className={`h-5 w-5 shrink-0 ${row.kind==='safety'?'text-danger':'text-brand'}`} aria-hidden/><div className="min-w-0 flex-1"><h3 className="font-semibold break-words">{row.title}</h3><p className="text-sm text-ink-soft">{row.body}</p><p className="text-xs text-ink-muted mt-2">{fmt(row.at)} IST · {row.read?'Seen in inbox':'Unread'} · In-app only</p></div></div><div className="flex flex-wrap gap-3 items-center"><Link to={row.path} className="text-brand underline text-sm font-medium">Open details</Link>{!row.read&&<Button variant="secondary" disabled={busy} onClick={()=>mutate(()=>api.patch(`/notifications/${row.id}/read`),'Marked as read. This does not acknowledge or resolve a family safety alert.')}>Mark as read</Button>}</div></article>})}
 <p className="text-xs text-ink-muted">Recent updates only. Open each section for full records.</p>
 </CardBody></Card>
 <Card><CardHeader title="Routine notification preferences"/><CardBody className="space-y-3"><p className="text-sm text-ink-muted">Hides routine items from this inbox. Family safety alerts cannot be muted.</p>{Object.entries(types).filter(([k])=>k!=='safety').map(([k,[label]])=><Checkbox key={k} label={label} checked={!muted.includes(k)} disabled={busy||!inbox.data||!!inbox.error} onChange={e=>{const next=e.target.checked?muted.filter(x=>x!==k):[...muted,k];mutate(()=>api.patch('/notifications/preferences',{muted:next}),'Notification preferences saved.');}}/>)}<p className="text-xs text-ink-muted">Appointment and medicine schedules are not changed by these preferences.</p></CardBody></Card>
 <Card><CardHeader title="Browser alerts (optional)"/><CardBody className="space-y-3"><p className="text-sm text-ink-muted">Browser alerts appear while this inbox is open. No medical details are shown.</p><Button variant="secondary" onClick={()=>{if(localEnabled){setLocalEnabled(false);known.current=null;setLocalStatus('Page-only alerts disabled.');}else enableLocal();}}>{localEnabled?'Disable page alerts':'Enable page alerts'}</Button>{localStatus&&<p role="status" className="text-sm">{localStatus}</p>}</CardBody></Card></div>;
}
