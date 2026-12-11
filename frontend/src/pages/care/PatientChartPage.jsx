import { StaffFollowUps, ReviewReport } from '../../components/journey/Journey.jsx';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FilePlus2, Pill, Plus, ShieldAlert, Stethoscope, Upload, X } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, InlineAlert, PageHeader, Select, Skeleton, StatusBadge } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { ageFrom, formatDateTimeTz, fullName } from '../../lib/format.js';
import { EncounterModal, PrescriptionModal } from './ChartModals.jsx';

const SEVERITY_TONE = { mild: 'neutral', moderate: 'warning', severe: 'danger' };

function ReportsPanel({ patientId }) {
  const { can } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const { data, loading, error: listError, refetch } = useAsync(async () => unwrap(await api.get(`/patients/${patientId}/documents`)), [patientId]);
  const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
  if (!can('clinical:read')) return null;
  const canUpload = can('clinical:write');

  const upload = async (event) => {
    event.preventDefault();
    if (!file) return;
    if (!allowedTypes.includes(file.type)) { setError('Choose a PDF, PNG, JPEG or WebP file.'); return; }
    setBusy(true);
    setError(null);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('The selected file could not be read.'));
        reader.readAsDataURL(file);
      });
      const document = unwrap(await api.post('/documents', { patientId, fileName: file.name, contentBase64: base64, ...(note.trim() && { note: note.trim() }) }));
      toast.success('Report uploaded');
      setFile(null);
      setNote('');
      event.target.reset();
      refetch();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not upload this report.'));
    } finally {
      setBusy(false);
    }
  };

  const download = async (document) => {
    try {
      const response = await api.get(`/documents/${document.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = document.originalName;
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader title="Reports" description="Upload and download original reports." />
      <CardBody className="space-y-4">
        {canUpload && <form onSubmit={upload} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Input label="Report file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <Input label="Optional note" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
          <Button type="submit" icon={Upload} loading={busy} disabled={!file}>Upload report</Button>
        </form>}
        <p className="text-xs text-ink-muted">Allowed: PDF, PNG, JPEG and WebP. The server validates file bytes, size and active PDF content.</p>
        {error && <InlineAlert>{error}</InlineAlert>}
        {listError ? <ErrorState message={listError} onRetry={refetch} /> : loading && !data ? <Skeleton className="h-16" /> : data?.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line">{data.map((document) => <li key={document.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div><p className="text-sm font-medium">{document.originalName}</p><p className="text-xs text-ink-muted">{document.contentType} · {Math.ceil(document.size / 1024)} KB · {document.status}</p></div>
            <div className="min-w-0 w-full space-y-2"><Button size="sm" variant="secondary" onClick={() => download(document)}>Download original</Button><ReviewReport report={document} onReviewed={refetch}/></div>
          </li>)}</ul>
        ) : <p className="text-sm text-ink-muted">No reports uploaded for this patient.</p>}
      </CardBody>
    </Card>
  );
}

function Allergies({ patientId, allergies, canEdit, onChanged }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ substance: '', reaction: '', severity: 'moderate' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const add = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api.post(`/patients/${patientId}/allergies`, { substance: form.substance.trim(), severity: form.severity, ...(form.reaction.trim() && { reaction: form.reaction.trim() }) }); setForm({ substance: '', reaction: '', severity: 'moderate' }); setAdding(false); toast.success('Allergy recorded'); onChanged(); }
    catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  };
  const remove = async (a) => { try { await api.delete(`/patients/${patientId}/allergies/${a._id}`); toast.success('Allergy removed'); onChanged(); } catch (err) { toast.error(getErrorMessage(err)); } };
  return (
    <Card>
      <CardHeader title="Allergies" description="Prescriptions are checked against these." action={canEdit && !adding && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAdding(true)}>Add</Button>} />
      <CardBody className="space-y-3">
        {allergies.length === 0 && !adding && <p className="text-sm text-ink-muted">No known allergies recorded.</p>}
        <ul className="flex flex-wrap gap-2">{allergies.map((a) => (
          <li key={a._id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
            <ShieldAlert className={`h-4 w-4 ${a.severity === 'severe' ? 'text-danger' : 'text-warning'}`} aria-hidden /><span className="font-medium">{a.substance}</span>
            <Badge tone={SEVERITY_TONE[a.severity]}>{a.severity}</Badge>{a.reaction && <span className="text-ink-muted">{a.reaction}</span>}
            {canEdit && <button type="button" aria-label={`Remove ${a.substance}`} onClick={() => remove(a)} className="text-ink-faint hover:text-danger"><X className="h-4 w-4" /></button>}
          </li>))}</ul>
        {adding && (
          <form onSubmit={add} className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
            {error && <InlineAlert className="sm:col-span-4">{error}</InlineAlert>}
            <Input label="Substance" required value={form.substance} onChange={(e) => setForm({ ...form, substance: e.target.value })} />
            <Input label="Reaction" value={form.reaction} onChange={(e) => setForm({ ...form, reaction: e.target.value })} />
            <Select label="Severity" options={['mild', 'moderate', 'severe'].map((v) => ({ value: v, label: v }))} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} />
            <div className="flex gap-2"><Button type="submit" loading={busy} disabled={form.substance.trim().length < 2}>Save</Button><Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

/** The clinician's view of one patient: allergies, visit notes and prescriptions. */
export default function PatientChartPage({ backTo }) {
  const { patientId } = useParams();
  const [params] = useSearchParams();
  const appointmentId = params.get('appointment') ?? undefined;
  const { identity, can } = useAuth();
  const tz = identity.activeOrganization.timezone;
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get(`/patients/${patientId}/chart`)), [patientId]);
  const [encModal, setEncModal] = useState(null); // { id? }
  const [rxModal, setRxModal] = useState(null);   // { id? }

  if (error) return <Card><ErrorState message={error} onRetry={refetch} /></Card>;
  if (loading && !data) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-32" /><Skeleton className="h-64" /></div>;
  const p = data.patient;

  return (
    <>
      <Link to={backTo} className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand"><ArrowLeft className="h-4 w-4" />Back to patients</Link>
      <PageHeader title={fullName(p)}
        description={`MRN ${p.mrn} · ${p.dateOfBirth ? `${ageFrom(p.dateOfBirth)} yrs` : 'age not recorded'} · ${p.gender === 'unknown' ? 'gender not recorded' : p.gender} · blood group ${p.bloodGroup === 'unknown' ? 'unknown' : p.bloodGroup}${p.phone ? ` · ${p.phone}` : ''}`}
        actions={<>
          {can('clinical:write') && <Button icon={FilePlus2} onClick={() => setEncModal({})}>New visit note</Button>}
          {can('clinical:sign') && <Button variant="secondary" icon={Pill} onClick={() => setRxModal({})}>New prescription</Button>}
        </>} />
      {appointmentId && <InlineAlert tone="info" className="mb-4">You opened this chart from an appointment. A new visit note will be linked to it.</InlineAlert>}
      <div className="space-y-6">
        <Allergies patientId={patientId} allergies={data.allergies} canEdit={can('clinical:write')} onChanged={refetch} />

        <ReportsPanel key={patientId} patientId={patientId} />
        <StaffFollowUps key={patientId} patientId={patientId} />

        <Card>
          <CardHeader title="Visit notes" description="Drafts are visible only to their author. Signed records are permanent; corrections are amendments." />
          {data.encounters.length === 0 ? <EmptyState icon={Stethoscope} title="No visits recorded" description="Create a visit note to start this patient's record." /> : (
            <ul className="divide-y divide-line">{data.encounters.map((e) => (
              <li key={e._id}><button type="button" onClick={() => setEncModal({ id: e._id })} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-brand-50/50">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.chiefComplaint || 'No chief complaint'}</span>
                  <span className="block text-xs text-ink-muted">{formatDateTimeTz(e.visitDate, tz)} · Dr. {e.doctorName}{e.diagnoses?.length ? ` · ${e.diagnoses.map((d) => d.description).join(', ')}` : ''}</span></span>
                {e.version > 1 && <Badge tone="warning">Amended</Badge>}<StatusBadge status={e.status} /></button></li>))}</ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Prescriptions" />
          {data.prescriptions.length === 0 ? <EmptyState icon={Pill} title="No prescriptions" /> : (
            <ul className="divide-y divide-line">{data.prescriptions.map((r) => (
              <li key={r._id}><button type="button" onClick={() => setRxModal({ id: r._id })} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-brand-50/50">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.rxNumber ?? 'Draft'} · {r.items.map((i) => i.medicine).join(', ')}</span>
                  <span className="block text-xs text-ink-muted">{formatDateTimeTz(r.issuedAt ?? r.createdAt, tz)} · Dr. {r.doctorName}</span></span>
                <StatusBadge status={r.status} /></button></li>))}</ul>
          )}
        </Card>
      </div>

      {encModal && <EncounterModal patientId={patientId} appointmentId={appointmentId} encounterId={encModal.id} onClose={() => setEncModal(null)} onChanged={refetch} />}
      {rxModal && <PrescriptionModal patientId={patientId} rxId={rxModal.id} onClose={() => setRxModal(null)} onChanged={refetch} />}
    </>
  );
}
