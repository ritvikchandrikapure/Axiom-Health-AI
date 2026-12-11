import { useState } from 'react';
import { ShieldAlert, PauseCircle, Archive } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Input, InlineAlert, Modal, Textarea } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, getErrorMessage } from '../../lib/api.js';

export default function LifecycleSettings({ org }) {
  const { identity, logout }=useAuth(); const toast=useToast();
  const [action,setAction]=useState(null), [name,setName]=useState(''), [reason,setReason]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('');
  if (!['org_admin','clinic_owner_doctor'].includes(identity?.roleKey)) return null;
  const choose=status=>{setAction(status);setName('');setReason('');setError('');};
  const submit=async e=>{e.preventDefault();setBusy(true);setError('');try {
    await api.patch('/organization/lifecycle',{status:action,reason:reason.trim(),confirmName:name});
    toast.success(action==='closed'?'Organization closed. Patient records retained.':'Organization deactivated. Patient records retained.');
    await logout();
  } catch(e){setError(getErrorMessage(e));} finally{setBusy(false);}};
  return <Card className="max-w-3xl border-danger/30"><CardHeader title="Organization lifecycle" description="Manage your facility’s public availability and closure."/><CardBody className="space-y-4">
    <div className="flex gap-3 rounded-xl bg-page p-3 text-sm"><ShieldAlert className="h-5 w-5 shrink-0 text-danger"/><p>Both options stop new bookings and staff access. Patient records stay with patients. Close all open visits first.</p></div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4"><div><p className="font-semibold">Temporarily deactivate</p><p className="text-sm text-ink-muted">A platform administrator can restore access on request.</p></div><Button variant="secondary" icon={PauseCircle} onClick={()=>choose('deactivated')}>Deactivate facility</Button></div>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold text-danger">Delete listing / close organization</p><p className="text-sm text-ink-muted">Permanent closure of the listing, not erasure of medical records.</p></div><Button variant="danger" icon={Archive} onClick={()=>choose('closed')}>Delete listing</Button></div>
    {action && <Modal open dismissible={!busy} onClose={()=>setAction(null)} title={action==='closed'?'Permanently close facility?':'Deactivate facility?'} description={org.name}><form onSubmit={submit} className="space-y-4"><p className="text-sm">{action==='closed'?'This cannot be undone through the platform.':'Only a platform administrator can reactivate the facility.'} You will be signed out. Patients retain read-only access to their records.</p>{error&&<InlineAlert>{error}</InlineAlert>}<Textarea label="Reason" required minLength={5} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/><Input label={`Type ${org.name} to confirm`} required value={name} onChange={e=>setName(e.target.value)} autoComplete="off"/><div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setAction(null)}>Cancel</Button><Button type="submit" variant="danger" loading={busy} disabled={name!==org.name||reason.trim().length<5}>Confirm {action==='closed'?'closure':'deactivation'}</Button></div></form></Modal>}
  </CardBody></Card>;
}
