import { useState } from 'react';
import RecordTimeline from '../../components/records/RecordTimeline.jsx';
import { hasTimelineNext } from '../../lib/recordTimeline.js';
import { ClipboardList, Pill, Printer, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Modal, PageHeader, Skeleton, StatusBadge, Select, InlineAlert } from '../../components/ui/index.js';
import { PrescriptionSheet } from '../care/ChartModals.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { formatDateTimeTz } from '../../lib/format.js';

const VITAL_LABELS = { systolic: ['BP sys', 'mmHg'], diastolic: ['BP dia', 'mmHg'], heartRate: ['Heart rate', 'bpm'], temperatureC: ['Temp', '°C'], spo2: ['SpO₂', '%'], respiratoryRate: ['Resp', '/min'], weightKg: ['Weight', 'kg'], heightCm: ['Height', 'cm'] };

/** Read-only: signed visit notes, issued prescriptions and allergies. Drafts are never shown to patients. */
export default function RecordsPage() {
  const { identity } = useAuth();
  const { data: providers, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/patient-history/providers')), [identity.user.id, identity.activeOrganization?.id]);
  const [selected, setSelected] = useState('');
  const provider = providers?.find(p=>p.id===selected) ?? providers?.find(p=>p.id===identity.activeOrganization?.id) ?? providers?.[0];
  return <><PageHeader title="Medical records" description="Your personal healthcare history, including records from facilities that are no longer available for booking."/>
    {error ? <Card><ErrorState message={error} onRetry={refetch}/><CardBody><p className="text-sm text-ink-muted">Reload the page if your clinic list looks out of date.</p></CardBody></Card> : loading ? <Skeleton className="h-40"/> : !provider ? <Card><EmptyState icon={ClipboardList} title="No linked records yet" description="Your medical history will appear after you receive care."/></Card> : <div className="space-y-4"><Card><CardBody className="flex flex-wrap items-end gap-4"><div className="min-w-0 flex-1"><Select label="Care provider" value={provider.id} onChange={e=>setSelected(e.target.value)} options={providers.map(p=>({value:p.id,label:p.name+(['active','trial'].includes(p.status)?'':' (historical records)')}))}/></div><StatusBadge status={provider.status}/></CardBody></Card>{!['active','trial'].includes(provider.status)&&<InlineAlert tone="info">This provider no longer takes bookings. Past records are read-only.</InlineAlert>}<ProviderRecords key={provider.id} provider={provider}/></div>}
  </>;
}
function ProviderRecords({provider}) {
  const { identity } = useAuth();
  const tz = provider.timezone || 'Asia/Kolkata';
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get(`/patient-history/${provider.id}`,{params:{page}})), [provider.id,page]);
  const [tab, setTab] = useState('timeline');
  const [rx, setRx] = useState(null);
  const [downloadError,setDownloadError]=useState('');
  async function download(d) {setDownloadError('');try{const res=await api.get(`/patient-history/${provider.id}/documents/${d.id}/download`,{responseType:'blob'});const url=URL.createObjectURL(res.data);const a=document.createElement('a');a.href=url;a.download=d.originalName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setDownloadError(getErrorMessage(e));}}

  return (
    <>

      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : loading ? <Skeleton className="h-72" /> : (
        <div className="space-y-6">
          {data.allergies.length > 0 && (
            <Card><CardBody className="flex flex-wrap items-center gap-2"><ShieldAlert className="h-5 w-5 text-warning" aria-hidden /><span className="text-sm font-medium">Allergies:</span>
              {data.allergies.map((a) => <Badge key={a._id} tone={a.severity === 'severe' ? 'danger' : 'warning'}>{a.substance}{a.reaction ? ` (${a.reaction})` : ''}</Badge>)}</CardBody></Card>
          )}
          <div role="group" aria-label="Record type" className="flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1">
            {[['timeline','Timeline'], ['visits','Visits'], ['prescriptions','Prescriptions'], ['documents','Reports'], ['appointments','Appointments'], ['messages','Consultation chat'], ['payments','Payments'], ['followups','Follow-ups']].map(([k, l]) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => {setTab(k);setPage(1);setRx(null);}} className={`rounded-full px-3 py-1.5 text-sm font-medium transition-all ${tab === k ? 'bg-gradient-to-r from-brand-fill to-brand-fill-2 text-brand-contrast shadow-brand' : 'text-ink-soft hover:bg-page'}`}>{l}</button>))}
          </div>

          {tab === 'timeline' ? <RecordTimeline data={data} tz={tz} onOpen={event=>{setTab(event.type);setRx(event.type==='prescriptions'?event.row:null);}}/> : tab === 'visits' ? (data.visits.length === 0 ? <Card><EmptyState icon={ClipboardList} title="No visit records yet" description="After a consultation, your doctor's signed summary appears here." /></Card> : (
            <div className="space-y-4">{data.visits.map((v) => (
              <Card key={v.id}><CardBody>
                <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-base font-semibold">{v.chiefComplaint}</h3><p className="text-sm text-ink-muted">{formatDateTimeTz(v.visitDate, tz)} · Dr. {v.doctorName}</p></div>{v.amended && <Badge tone="warning">Corrected</Badge>}</div>
                {Object.keys(v.vitals ?? {}).length > 0 && <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">{Object.entries(v.vitals).map(([k, val]) => <div key={k}><dt className="inline text-ink-muted">{VITAL_LABELS[k]?.[0]}: </dt><dd className="inline font-medium">{val} {VITAL_LABELS[k]?.[1]}</dd></div>)}</dl>}
                {v.diagnoses?.length > 0 && <p className="mt-3 text-sm"><span className="text-ink-muted">Diagnosis: </span><span className="font-medium">{v.diagnoses.map((d) => d.description).join(', ')}</span></p>}
                {v.notes && <p className="mt-3 whitespace-pre-line text-sm text-ink-soft">{v.notes}</p>}
                {v.plan && <p className="mt-3 whitespace-pre-line rounded-lg bg-page px-3 py-2 text-sm"><span className="font-medium">Plan: </span>{v.plan}</p>}
              </CardBody></Card>))}</div>
          )) : tab === 'prescriptions' ? (data.prescriptions.length === 0 ? <Card><EmptyState icon={Pill} title="No prescriptions yet" /></Card> : (
            <Card><ul className="divide-y divide-line">{data.prescriptions.map((r) => (
              <li key={r.id}><button type="button" onClick={() => setRx(r)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left hover:bg-brand-50/50">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.rxNumber} · {r.items.map((i) => i.medicine).join(', ')}</span><span className="block text-xs text-ink-muted">{formatDateTimeTz(r.issuedAt, tz)} · Dr. {r.doctorName}</span></span><StatusBadge status={r.status} /></button></li>))}</ul></Card>
          )) : <Card><CardBody className="space-y-3">{downloadError&&<InlineAlert>{downloadError}</InlineAlert>}{!data[tab]?.length?<EmptyState title="No records on this page"/>:data[tab].map(row=><div key={row.id||row._id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line p-4 text-sm"><div className="min-w-0 flex-1 break-words">
            {tab==='documents'?<><p className="font-semibold">{row.originalName}</p><p className="text-ink-muted">{formatDateTimeTz(row.createdAt,tz)}</p>{row.reviewNote&&<p>{row.reviewNote}</p>}</>:tab==='appointments'?<><p className="font-semibold">Dr. {row.doctorName} · {row.mode?.replace('_',' ')}</p><p>{formatDateTimeTz(row.start,tz)}</p><p className="text-ink-muted">{row.reason}</p></>:tab==='messages'?<><p className="font-semibold capitalize">{row.senderRole} · {formatDateTimeTz(row.createdAt,tz)}</p><p className="whitespace-pre-wrap">{row.body||row.file?.originalName||'Attachment'}</p><p className="text-xs text-ink-muted">Consultation reference: {row.appointmentId}</p></>:tab==='payments'?<><p className="font-semibold">{row.description||'Consultation payment'} · {row.currency} {(row.amountMinor/100).toFixed(2)}</p><p>{row.receiptNumber||'No receipt number'} · {row.provider==='demo'?'Demo transaction':'Clinic payment'}</p></>:<><p className="font-semibold">{row.title}</p><p>Due: {row.dueDate}</p><p className="whitespace-pre-wrap">{row.instructions}</p></>}
            </div>{tab==='documents'?<Button variant="secondary" onClick={()=>download(row)}>Download</Button>:row.status&&<StatusBadge status={row.status}/>}</div>)}</CardBody></Card>}
          <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-sm text-ink-muted">Page {page} · up to {data.limit} records per category</span><Button variant="secondary" disabled={tab==='timeline'?!hasTimelineNext(data):(data[tab]?.length||0)<data.limit} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
        </div>
      )}
      {rx && (
        <Modal open onClose={() => setRx(null)} size="lg" title={`Prescription ${rx.rxNumber}`} footer={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button><Button onClick={() => setRx(null)}>Close</Button></>}>
          <PrescriptionSheet rx={{ ...rx, patient: { firstName: identity.user.firstName, lastName: identity.user.lastName } }} orgName={provider.name} tz={tz} />
        </Modal>
      )}
    </>
  );
}
