import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { CalendarDays, Clock3, FileText, MapPin, RefreshCw, QrCode, Bell, Download } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Input, InlineAlert, PageHeader, Skeleton, StatusBadge, Textarea } from '../ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useVisiblePolling } from '../../hooks/useVisiblePolling.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../context/ToastContext.jsx';
import { api, unwrap, getErrorMessage, sharedGet } from '../../lib/api.js';
import { formatDateTimeTz, formatTime, todayIn } from '../../lib/format.js';
import { ModeBadge, PaymentBadge } from '../consult/ConsultBadges.jsx';
import { calendarFile } from '../../lib/careCalendar.js';

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function useRefresh(fn) {
  useVisiblePolling(fn, 20000);
}
function State({ query, children }) {
  if (query.error) return <ErrorState message={query.error} onRetry={query.refetch} />;
  if (!query.data) return <Skeleton className="h-24" />;
  return children(query.data);
}
const addressText = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.postalCode].filter(Boolean).join(', ');
export function AppointmentCard({ appointment: a, clinic, tz, actions, queue, showQr = false }) {
  const [expanded, setExpanded] = useState(showQr);
  const active = ['scheduled','checked_in'].includes(a.status);
  const address = addressText(clinic?.address);
  return <article className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><ModeBadge mode={a.mode}/><StatusBadge status={a.status}/></div>
    <h3 className="mt-3 break-words text-lg font-semibold">{a.doctorName}</h3>
    <p className="mt-1 flex gap-2 text-sm text-ink-muted"><CalendarDays className="h-4 w-4 shrink-0"/>{formatDateTimeTz(a.start, tz)} · {tz}</p>
    <p className="mt-2 flex gap-2 break-words text-sm"><MapPin className="h-4 w-4 shrink-0 text-brand"/>{clinic?.name || 'Your clinic'}{a.mode === 'in_person' && address ? ` · ${address}` : ''}</p>
    {a.paymentStatus && <div className="mt-2"><PaymentBadge status={a.paymentStatus}/></div>}
    {queue && <div className="mt-3 rounded-xl bg-brand-50 p-3 text-sm text-ink"><strong>Queue position {queue.position}</strong><p>{queue.ahead} ahead of you in this doctor's check-in list.</p></div>}
    {active && <div className="mt-4 flex flex-wrap gap-2">
      {a.mode === 'in_person' && <Button size="sm" variant="secondary" icon={QrCode} onClick={() => setExpanded(x => !x)} aria-expanded={expanded}>{expanded ? 'Hide pass' : 'Check-in pass'}</Button>}
      {a.status === 'scheduled' && new Date(a.start) > new Date() && <Button size="sm" variant="secondary" icon={Bell} onClick={() => saveBlob(new Blob([calendarFile(a)], { type: 'text/calendar;charset=utf-8' }), 'appointment.ics')}>Calendar reminder</Button>}
    </div>}
    {expanded && active && a.mode === 'in_person' && <div className="mt-3 rounded-xl border border-line p-3 text-center"><div className="mx-auto w-fit rounded-lg bg-white p-3"><QRCodeSVG value={a.id} size={128} title="Appointment reference QR" /></div><p className="mt-2 break-all font-mono text-xs">{a.id}</p><p className="mt-1 text-xs text-ink-muted">Show reception in person. This code is a reference, not proof of identity.</p></div>}
    {active && a.mode === 'in_person' && clinic?.contactPhone && <a className="mt-3 block text-sm text-brand underline" href={`tel:${clinic.contactPhone}`}>Call clinic</a>}
    {actions && <div className="mt-4 border-t border-line pt-3">{actions}</div>}
  </article>;
}
export function ClinicQR({ org }) {
  const toast = useToast();
  const url = `${window.location.origin}/clinic/join?org=${encodeURIComponent(org.slug)}`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success('Clinic link copied'); } catch { toast.error('Copy the link manually from the field.'); } };
  return <Card className="max-w-3xl"><CardHeader title="Patient onboarding QR" description="Display at reception or share the registration link."/><CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className="w-fit shrink-0 rounded-xl border bg-white p-3"><QRCodeSVG value={url} size={156} title="Clinic registration QR"/></div><div className="min-w-0 flex-1 space-y-3"><p className="text-sm">Scan with a phone camera to create or connect a patient account. No patient data is encoded.</p><Input label="Clinic registration link" value={url} readOnly onFocus={e => e.target.select()}/><Button onClick={copy} variant="secondary">Copy link</Button><p className="text-xs text-ink-muted">For phone access, use a reachable clinic website URL, not localhost.</p></div></CardBody></Card>;
}
export function ClinicJoinLanding() {
  const { status, identity, joinOrganization } = useAuth(); const [params] = useSearchParams();
  const slug = params.get('org') ?? ''; const valid = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const join = async () => { setBusy(true); setError(''); try { await joinOrganization({ organizationSlug: slug }); window.location.assign('/patient'); } catch (e) { setError(getErrorMessage(e)); } finally { setBusy(false); } };
  return <main className="mx-auto max-w-lg px-4 py-12"><Card><CardHeader title="Connect to your clinic" description="AXIOM HealthAI · Patient onboarding"/><CardBody className="space-y-4">{!valid ? <InlineAlert>Invalid clinic code. Ask reception for a new QR.</InlineAlert> : <><p className="text-sm">Clinic code: <strong className="break-all">{slug}</strong></p><p className="text-sm text-ink-muted">Only continue if this is the clinic you intend to connect with.</p>{status === 'loading' ? <Skeleton className="h-12"/> : status === 'anonymous' ? <div className="grid gap-3"><Link className="rounded-full bg-brand-fill px-4 py-3 text-center text-white" to={`/register/patient?org=${encodeURIComponent(slug)}`}>Create patient account</Link><Link className="rounded-full border border-line px-4 py-3 text-center" to="/login" state={{ from: `/clinic/join?org=${encodeURIComponent(slug)}` }}>Already registered? Sign in</Link></div> : identity.portal === 'patient' ? <Button onClick={join} loading={busy}>Confirm and connect</Button> : <p className="text-sm">Sign in with a patient account to connect.</p>}</>}{error && <InlineAlert>{error}</InlineAlert>}<Link className="block text-sm text-brand" to="/">Return home</Link></CardBody></Card></main>;
}
export function PatientJourney() {
  const { identity, can } = useAuth(); const org = identity.activeOrganization;
  const query = useAsync(async () => unwrap(await sharedGet('/journey/me')), [org.id]); useRefresh(query.poll);
  return <Card><CardHeader title="Your care journey" description="Next visits, live clinic queue and care reminders" action={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={query.refetch}>Refresh</Button>}/><CardBody><State query={query}>{data => {
    const pending = data.followUps.filter(t => t.status === 'pending'); const due = pending.filter(t => t.dueDate <= data.today).length;
    const soon = data.appointments.filter(a => a.status === 'scheduled' && new Date(a.start).getTime() >= Date.now() && new Date(a.start).getTime() <= Date.now() + 86400000).length;
    return <div className="space-y-4"><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Visits in 24h', soon], ['In OPD queue', data.queue.length], ['Follow-ups due', due], ['Reports awaiting review', data.pendingReports]].map(([label, value]) => <div key={label} className="rounded-xl border border-line p-3"><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-ink-muted">{label}</p></div>)}</div>
    {(soon > 0 || due > 0) && <InlineAlert tone="info">You have {soon} visit(s) in the next 24 hours and {due} follow-up(s) due. Review your care plan.</InlineAlert>}
    <div className="grid gap-3 lg:grid-cols-2">{data.appointments.slice(0, 4).map(a => <AppointmentCard key={a.id} appointment={a} clinic={data.clinic} tz={org.timezone} queue={data.queue.find(q => q.appointmentId === a.id)} />)}</div>
    {!data.appointments.length && <p className="text-sm text-ink-muted">No upcoming visits. Book an appointment when needed.</p>}
    <div className="flex flex-wrap gap-3 text-sm font-medium text-brand"><Link to="/patient/appointments">Manage appointments</Link>{can('self:records:read') && <Link to="/patient/care-plan">Reports & follow-ups</Link>}</div>
    <p className="text-xs text-ink-muted">Updated {formatTime(data.updatedAt, org.timezone)} · Refreshes every 20 seconds while open. Queue order may change for urgent care. Reminders here are in-app, not SMS.</p></div>;
  }}</State></CardBody></Card>;
}
export function QueuePage() {
  const { identity, can } = useAuth(); const toast = useToast(); const org = identity.activeOrganization;
  const query = useAsync(async () => unwrap(await api.get('/journey/queue')), [org.id]); useRefresh(query.poll);
  const [ref, setRef] = useState(''); const [busy, setBusy] = useState(false); const [preview, setPreview] = useState(null);
  const action = async (fn, message) => { setBusy(true); try { await fn(); toast.success(message); query.refetch(); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; } finally { setBusy(false); } };
  const checkIn = async e => { e.preventDefault(); setBusy(true); setPreview(null); try { setPreview(unwrap(await api.get(`/journey/check-in/${ref.trim()}`))); } catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); } };
  const confirm = async () => { if (await action(() => api.post('/journey/check-in', { appointmentId: preview.id }), 'Patient checked in')) { setRef(''); setPreview(null); } };
  return <div className="space-y-4"><PageHeader title="Live OPD queue" description="Today's in-person arrivals, grouped by doctor. Urgent cases follow clinic triage, not this list."/>{can('appointment:manage') && <Card><CardHeader title="Reception check-in" description="Verify the patient's identity and appointment, then scan with a keyboard QR reader or paste the appointment reference."/><CardBody><form onSubmit={checkIn} className="flex flex-col gap-3 sm:flex-row sm:items-end"><Input wrapperClassName="min-w-0 flex-1" label="Appointment reference" value={ref} onChange={e => { setRef(e.target.value); setPreview(null); }} required maxLength={24} autoComplete="off"/><Button type="submit" disabled={!/^[a-f0-9]{24}$/i.test(ref.trim())} loading={busy}>Find appointment</Button></form>{preview && <div className="mt-3 rounded-xl border border-line p-3"><p className="font-semibold">{preview.patientName} · {preview.patientMrn}</p><p className="text-sm">{preview.doctorName} · {formatDateTimeTz(preview.start, org.timezone)}</p><p className="my-2 text-xs text-ink-muted">Confirm identity before checking in.</p><Button onClick={confirm} loading={busy}>Confirm check-in</Button></div>}</CardBody></Card>}
  <Card><CardHeader title="Checked-in patients" action={<Button size="sm" variant="secondary" onClick={query.refetch}>Refresh</Button>}/><CardBody><State query={query}>{data => <><p className="mb-3 text-sm text-ink-muted">{data.items.length} checked in · Last updated {formatTime(data.updatedAt, org.timezone)}</p>{!data.items.length && <p className="text-sm">No patients in the queue.</p>}<div className="grid gap-3 md:grid-cols-2">{data.items.map(a => <article key={a.id} className="rounded-xl border border-line p-4"><Badge tone="brand">Position {a.position}</Badge><h3 className="mt-2 break-words font-semibold">{a.patientName}</h3><p className="text-sm text-ink-muted">{a.patientMrn} · {a.doctorName}</p><p className="mt-1 text-sm">Arrived {formatTime(a.checkedInAt, org.timezone)}</p><div className="mt-3 flex flex-wrap gap-2">{can('clinical:read') && <Link className="text-sm text-brand underline" to={`/${identity.portal}/patients/${a.patientId}?appointment=${a.id}`}>Open chart</Link>}{(can('appointment:manage') || can('clinical:write') && a.doctorUserId === identity.user.id) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => action(() => api.patch(`/appointments/${a.id}/status`, { status: 'completed' }), 'Visit completed')}>Complete visit</Button>}</div></article>)}</div></>}</State></CardBody></Card></div>;
}
function FollowUpList({ items, onClose, busy }) {
  return <div className="space-y-2">{!items.length && <p className="text-sm text-ink-muted">No follow-ups recorded.</p>}{items.map(t => <article className="rounded-xl border border-line p-3" key={t.id}><div className="flex flex-wrap items-center justify-between gap-2"><strong className="break-words text-sm">{t.title}</strong><Badge tone={t.displayStatus === 'overdue' ? 'danger' : t.status === 'completed' ? 'success' : 'neutral'}>{t.displayStatus}</Badge></div><p className="mt-1 text-sm">Due: {t.dueDate}</p>{t.instructions && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-muted">{t.instructions}</p>}{onClose && t.status === 'pending' && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={() => onClose(t.id, 'completed')}>Complete</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => onClose(t.id, 'cancelled')}>Cancel</Button></div>}</article>)}</div>;
}
export function StaffFollowUps({ patientId }) {
  const { identity, can } = useAuth(); const toast = useToast(); const tz = identity.activeOrganization.timezone;
  const query = useAsync(async () => unwrap(await api.get(`/journey/patients/${patientId}/follow-ups`)), [patientId, identity.activeOrganization.id]);
  const [title, setTitle] = useState(''); const [dueDate, setDue] = useState(todayIn(tz)); const [instructions, setInstructions] = useState(''); const [busy, setBusy] = useState(false);
  const write = async fn => { setBusy(true); try { await fn(); query.refetch(); toast.success('Follow-up updated'); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; } finally { setBusy(false); } };
  const add = async e => { e.preventDefault(); if (await write(() => api.post(`/journey/patients/${patientId}/follow-ups`, { title, dueDate, instructions }))) { setTitle(''); setInstructions(''); } };
  return <Card><CardHeader title="Follow-up tracking" description="Record next steps and close them only when the care team confirms completion."/><CardBody className="space-y-4">{can('clinical:sign') && <form onSubmit={add} className="grid gap-3 sm:grid-cols-2"><Input label="Next step" required value={title} maxLength={160} onChange={e => setTitle(e.target.value)}/><Input label="Due date" type="date" required min={todayIn(tz)} value={dueDate} onChange={e => setDue(e.target.value)}/><Textarea wrapperClassName="sm:col-span-2" label="Patient instructions (optional)" value={instructions} maxLength={1200} onChange={e => setInstructions(e.target.value)}/><Button type="submit" loading={busy} disabled={title.trim().length < 3}>Add follow-up</Button></form>}<State query={query}>{items => <FollowUpList items={items} busy={busy} onClose={can('clinical:sign') ? (id, status) => write(() => api.patch(`/journey/follow-ups/${id}`, { status })) : undefined}/>}</State></CardBody></Card>;
}
export function ReviewReport({ report, onReviewed }) {
  const { can } = useAuth(); const toast = useToast(); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  if (report.reviewedAt) return <div className="mt-2"><Badge tone="success">Clinician reviewed</Badge><p className="mt-1 whitespace-pre-wrap break-words text-sm">{report.reviewNote}</p></div>;
  if (!can('clinical:sign')) return <Badge tone="warning">Awaiting review</Badge>;
  return <form className="mt-2 space-y-2" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await api.post(`/journey/documents/${report.id}/review`, { note }); toast.success('Review recorded'); onReviewed(); } catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); } }}><Textarea label="Review note visible to patient" maxLength={1200} value={note} onChange={e => setNote(e.target.value)}/><Button size="sm" type="submit" loading={busy} disabled={note.trim().length < 3}>Sign report review</Button></form>;
}
export function PatientCarePlan() {
  const { identity } = useAuth(); const toast = useToast(); const org = identity.activeOrganization;
  const journey = useAsync(async () => unwrap(await sharedGet('/journey/me')), [org.id]);
  const reports = useAsync(async () => unwrap(await api.get('/journey/me/documents')), [org.id]);
  const [file, setFile] = useState(null); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');
  const upload = async e => { e.preventDefault(); if (!file) return; const form = e.currentTarget; setBusy(true); try { if (!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Choose a PDF or supported image.'); const b64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); }); await api.post('/journey/me/documents', { fileName: file.name, contentBase64: b64, note }); setFile(null); setNote(''); form.reset(); reports.refetch(); journey.refetch(); toast.success('Report uploaded for review'); } catch (err) { toast.error(getErrorMessage(err, 'Could not upload report. Check file type and size.')); } finally { setBusy(false); } };
  const download = async r => { try { const res = await api.get(`/journey/me/documents/${r.id}/download`, { responseType: 'blob' }); saveBlob(res.data, r.originalName); } catch (e) { toast.error(getErrorMessage(e)); } };
  return <div className="space-y-4"><PageHeader title="Reports & follow-ups" description="Track care after your visit. For urgent symptoms, contact emergency services rather than waiting for a report review."/><Card><CardHeader title="Your follow-ups"/><CardBody><State query={journey}>{data => <FollowUpList items={data.followUps}/>}</State></CardBody></Card><Card><CardHeader title="Medical reports" description="Upload an original report for your care team to review."/><CardBody className="space-y-4"><form onSubmit={upload} className="grid gap-3 sm:grid-cols-2"><Input label="Report file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" required onChange={e => setFile(e.target.files?.[0] ?? null)}/><Input label="Note (optional)" value={note} maxLength={300} onChange={e => setNote(e.target.value)}/><Button type="submit" loading={busy} disabled={!file}>Upload report</Button></form><State query={reports}>{items => <div className="space-y-2">{!items.length && <p className="text-sm text-ink-muted">No reports yet.</p>}{items.map(r => <article key={r.id} className="rounded-xl border border-line p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="min-w-0 break-all text-sm">{r.originalName}</strong><Badge tone={r.reviewedAt ? 'success' : 'warning'}>{r.reviewedAt ? 'Clinician reviewed' : 'Awaiting review'}</Badge></div>{r.reviewedAt && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{r.reviewNote}</p>}<Button className="mt-3" size="sm" variant="secondary" icon={Download} onClick={() => download(r)}>Download original</Button></article>)}</div>}</State></CardBody></Card></div>;
}
