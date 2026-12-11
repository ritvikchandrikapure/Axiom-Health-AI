import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { api, unwrap, getErrorMessage } from '../../lib/api.js';
import { TASKS, planWorkflow } from '../../lib/workflowAgent.js';

const button = 'rounded-lg border border-line px-3 py-2 text-sm font-medium disabled:opacity-50';
export default function WorkflowAgent({ onAsk }) {
  const {can} = useAuth();
  const [query,setQuery] = useState('');
  const [plan,setPlan] = useState(null);
  const [result,setResult] = useState(null);
  const [history,setHistory] = useState([]);
  const [error,setError] = useState('');
  const [consent,setConsent] = useState(false);
  const [busy,setBusy] = useState(false);
  const request = useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const available = Object.entries(TASKS).filter(([,task])=>can(task.permission));
  const task = plan?.kind==='task' && Object.hasOwn(TASKS,plan.tool) && can(TASKS[plan.tool].permission) ? TASKS[plan.tool] : null;
  const choose = next => {setPlan(next);setResult(null);setError('');setConsent(false);};
  async function suggestWithAI() {
    if (busy || request.current || !consent || plan?.kind !== 'unknown' || !query.trim()) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true);setConsent(false);setError('');
    try {
      const data = unwrap(await api.post('/ai/agent/suggest',{message:query.trim(),acknowledged:true},{signal:controller.signal,timeout:65000}));
      if (!controller.signal.aborted) choose(data);
    } catch(err) {if(!controller.signal.aborted)setError(getErrorMessage(err));}
    finally {if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  async function read() {
    if (!task?.read || busy || request.current) return;
    const controller = new AbortController(); request.current = controller;
    const tool = plan.tool; setBusy(true);setError('');setResult(null);
    try {
      const data = unwrap(await api.post('/ai/agent/read',{tool,confirmed:true},{signal:controller.signal}));
      if (controller.signal.aborted || data.tool !== tool) return;
      setResult(data);setHistory(old=>[{label:task.label,time:new Date().toLocaleTimeString()},...old].slice(0,8));
    } catch(err) {if(!controller.signal.aborted)setError(getErrorMessage(err));}
    finally {if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
  }
  return <section className="mb-4 space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="workflow-heading">
    <div><h2 id="workflow-heading" className="text-lg font-semibold">Healthcare workflow assistant</h2><p className="mt-1 text-sm text-ink-muted">Type what you need in English, Hindi or Hinglish.</p></div>
    <div className="flex flex-wrap items-center gap-3 text-sm"><a href="tel:112" className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white">Emergency: call 112</a><Link className="underline" to="/emergency">Emergency guide</Link></div>
    <form className="space-y-2" onSubmit={e=>{e.preventDefault();if(!busy)choose(planWorkflow(query));}}><label htmlFor="workflow-query" className="block text-sm font-medium">What would you like to do?</label><div className="flex flex-col gap-2 sm:flex-row"><input id="workflow-query" value={query} maxLength={300} disabled={busy} onChange={e=>{setQuery(e.target.value);choose(null);}} placeholder="e.g. show my follow-ups" className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2"/><button className={button} disabled={busy||!query.trim()}>Suggest task</button></div><p className="text-xs text-ink-muted">Do not enter personal or medical details.</p></form>
    <div className="flex flex-wrap gap-2">{available.map(([key,item])=><button key={key} type="button" className={button} disabled={busy} onClick={()=>{setQuery('');choose({kind:'task',tool:key});}}>{item.label}</button>)}</div>
    {plan?.kind==='emergency'&&<div role="alert" className="rounded-lg border border-red-500 p-3 text-sm"><strong>Possible emergency words detected.</strong> Do not wait for this assistant. If someone may need urgent help, call <a className="font-bold underline" href="tel:112">112</a> now. <Link className="underline" to="/emergency">Open emergency guide</Link>.</div>}
    {plan && plan.kind!=='emergency'&&!task&&<p role="status" className="text-sm">No match. Pick a shortcut above or use the AI chat below.</p>}
    {plan?.kind==='unknown'&&query.trim()&&<div className="space-y-2 rounded-lg border border-line p-3 text-sm"><p>Optional: ask the AI for a suggestion. Only your request text is sent, never clinic records.</p><label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>I agree to send this non-medical navigation request.</label><button type="button" className={button} disabled={!consent||busy} onClick={suggestWithAI}>{busy?'Requesting suggestion…':'Ask AI to suggest a task'}</button>{plan.reason==='real_provider_required'&&<p>Real AI provider required. Use local shortcuts instead.</p>}</div>}
    {task&&<div className="space-y-3 rounded-lg border border-line p-3"><h3 className="font-semibold">Suggested task: {task.label}</h3>{task.read?<><p className="text-sm">Confirm to load this information. Nothing is booked or changed.</p><button type="button" className={button} disabled={busy} onClick={read}>{busy?'Reading…':'Confirm and read'}</button></>:<p className="text-sm">Continue to the existing page to complete and confirm the action yourself.</p>}{plan.tool==='report_help'&&<button type="button" className={button} onClick={()=>onAsk('Explain common lab report terminology in general, without interpreting an individual report or recommending treatment.')}>Prepare general AI question</button>}<Link to={task.path} className="block text-sm font-medium underline">Open full workflow</Link></div>}
    {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
    {result&&<div role="status" className="space-y-2 rounded-lg border border-line p-3"><h3 className="font-semibold">Clinic result</h3><p className="text-sm">{result.total} {result.tool==='reports'?'uploaded reports':'matching records'}. {result.tool==='reports'?`${result.pending} awaiting review.`:result.rows.length<result.total?`Showing ${result.rows.length}.`:''}</p>{result.tool==='doctors'&&<p className="text-xs">Directory only; this is not a live slot or medical specialty recommendation.</p>}{result.rows?.length>0&&<ul className="divide-y divide-line">{result.rows.map((row,i)=><li className="py-2 text-sm" key={i}>{result.tool==='appointments'?`${new Date(row.start).toLocaleString(undefined,{timeZone:result.timezone})} · ${row.mode} · ${row.status}`:result.tool==='doctors'?`${row.name} — ${row.specialty}`:`${row.title} · ${row.dueDate} · ${row.status}`}</li>)}</ul>}<p className="text-xs text-ink-muted">Read at {new Date(result.asOf).toLocaleString()}. Refresh before relying on availability.</p><button type="button" className={button} onClick={()=>setResult(null)}>Clear result</button></div>}
    {history.length>0&&<details className="text-sm"><summary className="cursor-pointer font-medium">Activity this session</summary><ul className="mt-2 space-y-1">{history.map((item,i)=><li key={i}>{item.time} — {item.label}</li>)}</ul><button type="button" className="mt-2 underline" onClick={()=>setHistory([])}>Clear activity</button></details>}
  </section>;
}
