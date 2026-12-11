import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CalendarDays, MapPin, MessageSquare, Search, ShieldCheck, Stethoscope, Video, Navigation, FileText, HeartPulse } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, InlineAlert, Modal, Pagination, Skeleton } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { api, getErrorMessage, getMeta, unwrap, sharedGet } from '../../lib/api.js';
import { addressText, bookingPath, VISIT_OPTIONS } from '../../lib/careDirectory.js';

const ICONS = { in_person: CalendarDays, video: Video, chat: MessageSquare };
const field = 'h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand';

function FacilityCard({ facility, onChoose, onDetails }) {
  const address = addressText(facility);
  const modes = facility.consultationModes || [];
  const Icon = facility.type === 'hospital' ? Building2 : Stethoscope;
  return <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:shadow-pop">
    <div className="flex items-start gap-3 border-b border-line bg-gradient-to-br from-brand-50 to-surface p-5">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-fill text-white shadow-brand"><Icon className="h-7 w-7" aria-hidden /></span>
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-wider text-brand">{facility.type}</p><h3 className="mt-1 break-words text-lg font-semibold leading-tight text-ink">{facility.name}</h3><p className="mt-1 text-xs text-ink-muted">{facility.bookableDoctorCount ? `${facility.bookableDoctorCount} doctor(s) accepting bookings` : 'Online booking currently unavailable'}</p></div>
    </div>
    <div className="flex flex-1 flex-col gap-4 p-5">
      <div className="flex items-start gap-2 text-sm text-ink-soft"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden/><span className="break-words">{address || 'Address not provided by facility'}</span></div>
      <div className="flex flex-wrap gap-1.5" aria-label="Specialties">{facility.specialties?.length ? facility.specialties.slice(0, 3).map(s => <span key={s} className="rounded-full bg-page px-2.5 py-1 text-xs text-ink-soft">{s}</span>) : <span className="text-xs text-ink-muted">Specialties not listed</span>}{facility.specialties?.length > 3 && <span className="text-xs text-ink-muted">+{facility.specialties.length - 3} more</span>}</div>
      <div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Visit options</p><div className="flex flex-wrap gap-2">{modes.length ? modes.map(m => <span key={m} className="rounded-lg border border-line bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand">{VISIT_OPTIONS[m]}</span>) : <span className="text-xs text-ink-muted">No online booking options right now.</span>}</div></div>
      <div className="mt-auto space-y-2 pt-2">
        <Button className="w-full" icon={CalendarDays} disabled={!modes.includes('in_person')} onClick={() => onChoose(facility, 'in_person')}>Book appointment</Button>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" className="min-w-0 flex-1 px-2" icon={Video} disabled={!modes.includes('video')} onClick={() => onChoose(facility, 'video')}>Video consult</Button><Button variant="secondary" className="min-w-0 flex-1 px-2" icon={MessageSquare} disabled={!modes.includes('chat')} onClick={() => onChoose(facility, 'chat')}>Chat consult</Button></div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1"><button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => onDetails(facility)}>View details <ArrowRight className="inline h-3.5 w-3.5" aria-hidden/></button>{address && <a className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${facility.name}, ${address}`)}`} target="_blank" rel="noopener noreferrer"><Navigation className="h-3.5 w-3.5" aria-hidden/>Directions</a>}</div>
      </div>
    </div>
  </article>;
}

export default function CareDirectory() {
  const { identity, selectBookingOrganization } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState(''); const [city, setCity] = useState(''); const [type, setType] = useState(''); const [page, setPage] = useState(1);
  const [selection, setSelection] = useState(null); const [details, setDetails] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const term = useDebounce(search.trim(), 300); const cityTerm = useDebounce(city.trim(), 300);
  const directory = useAsync(async () => { const res = await sharedGet('/auth/booking-organizations', { params: { page, limit: 12, ...(term && { search: term }), ...(cityTerm && { city: cityTerm }), ...(type && { type }) } }); return { items: unwrap(res), meta: getMeta(res) }; }, [term, cityTerm, type, page]);
  const choose = (facility, mode) => { setDetails(null); setError(''); setSelection({ facility, mode }); };
  const continueBooking = async () => {
    if (!selection || busy) return;
    const { facility, mode } = selection;
    setBusy(true); setError('');
    try {
      if (identity.activeOrganization?.id !== facility.id) {
        const next = await selectBookingOrganization({ organizationId: facility.id, consent: true });
        if (next.activeOrganization?.id !== facility.id || next.roleKey !== 'patient') throw new Error('Wrong booking context');
      }
      navigate(bookingPath(facility.id, mode));
    } catch (err) { setError(getErrorMessage(err, 'Could not prepare the selected provider. Please try again.')); } finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><div className="health-kicker"><Stethoscope size={15}/> FIND CARE</div><h1 className="mt-2 text-3xl sm:text-4xl">Find the right care</h1><p className="mt-2 text-sm text-ink-muted">Search registered hospitals and clinics. No clinic code needed.</p></div><Link to="/patient/appointments" className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm font-semibold text-brand"><CalendarDays size={18}/> My appointments</Link></header>
    <section id="care-directory" className="scroll-mt-24 space-y-4" aria-labelledby="directory-heading">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 id="directory-heading" className="text-2xl font-semibold tracking-tight">Hospitals &amp; clinics</h2><p className="mt-1 text-sm text-ink-muted">Choose a provider to see available visit options.</p></div><div className="flex items-center gap-3">{!directory.loading && directory.data?.meta && <span className="text-sm font-medium text-ink-muted">{directory.data.meta.total} providers</span>}<Button size="sm" variant="secondary" loading={directory.loading} onClick={()=>directory.refetch()}>Refresh providers</Button></div></div>
      <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
        <label className="min-w-0 text-xs font-semibold text-ink-soft">Search name or address<input className={`${field} mt-1.5`} value={search} maxLength={80} placeholder="Hospital, clinic or address" onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
        <label className="min-w-0 text-xs font-semibold text-ink-soft">City<input className={`${field} mt-1.5`} value={city} maxLength={100} placeholder="Any city" onChange={e=>{setCity(e.target.value);setPage(1);}}/></label>
        <label className="min-w-0 text-xs font-semibold text-ink-soft">Provider type<select className={`${field} mt-1.5`} value={type} onChange={e=>{setType(e.target.value);setPage(1);}}><option value="">All providers</option><option value="hospital">Hospitals</option><option value="clinic">Clinics</option></select></label>
      </div>
      {directory.loading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(i=><Skeleton key={i} className="h-80 rounded-2xl"/>)}</div> : directory.error ? <Card><ErrorState message={directory.error} onRetry={directory.refetch}/></Card> : !directory.data?.items.length ? <Card><EmptyState icon={Building2} title="No matching providers" description="Try another city or search. Only active hospitals and clinics registered on HealthAI are listed." action={<Button variant="secondary" onClick={()=>{setSearch('');setCity('');setType('');setPage(1);}}>Clear filters</Button>}/>{page>1 && <Button variant="secondary" onClick={()=>setPage(1)}>Return to first page</Button>}</Card> : <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{directory.data.items.map(facility=><FacilityCard key={facility.id} facility={facility} onChoose={choose} onDetails={setDetails}/>)}</div><Pagination meta={directory.data.meta} onPage={setPage}/></>}
    </section>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden/><div><p className="font-semibold">Your records stay private</p><p className="text-sm text-ink-muted">Each provider has a separate patient record. Browsing does not share your medical history.</p></div></div><Link to="/patient/my-care" className="text-sm font-semibold text-brand hover:underline">My clinic care <ArrowRight className="inline h-4 w-4" aria-hidden/></Link></div>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-400/25 dark:bg-red-500/10"><div className="flex items-start gap-3"><HeartPulse className="mt-0.5 h-5 w-5 shrink-0 text-red-700 dark:text-red-300" aria-hidden/><div><p className="font-semibold text-red-900 dark:text-red-100">Need urgent help?</p><p className="text-sm text-red-800 dark:text-red-200">Call 112 in an emergency. Do not wait for an appointment.</p></div></div><Link className="rounded-full bg-red-700 px-4 py-2.5 text-sm font-semibold text-white" to="/patient/emergency">Emergency center</Link></section>
    {details && <Modal open onClose={()=>setDetails(null)} title={details.name} description={`${details.type} · Registered on HealthAI`}><div className="space-y-4 text-sm"><p><strong>Address: </strong>{addressText(details) || 'Not provided'}</p><p><strong>Specialties: </strong>{details.specialties?.join(', ') || 'Not listed'}</p><p><strong>Doctors accepting bookings: </strong>{details.bookableDoctorCount}</p><p className="text-ink-muted">Pick a doctor and date to see live slots and fees.</p><div className="flex flex-wrap gap-2">{(details.consultationModes || []).map(mode=><Button key={mode} icon={ICONS[mode]} onClick={()=>choose(details,mode)}>{VISIT_OPTIONS[mode]}</Button>)}</div></div></Modal>}
    {selection && <Modal open size="sm" dismissible={!busy} onClose={()=>{if(!busy)setSelection(null);}} title={`Continue to ${VISIT_OPTIONS[selection.mode].toLowerCase()}`} description={selection.facility.name} footer={<><Button variant="secondary" disabled={busy} onClick={()=>setSelection(null)}>Cancel</Button><Button loading={busy} onClick={continueBooking}>Continue to booking</Button></>}><div className="space-y-3 text-sm"><p>Choose a doctor, date and time on the next screen. No clinic code is needed.</p>{identity.activeOrganization?.id !== selection.facility.id && <p className="rounded-xl bg-page p-3 text-ink-soft">Continuing creates your patient profile (name, contact) at this provider. Other clinics’ records are not copied.</p>}{error && <InlineAlert>{error}</InlineAlert>}</div></Modal>}
  </div>;
}
