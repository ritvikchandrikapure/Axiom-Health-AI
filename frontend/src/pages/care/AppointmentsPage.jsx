import { AppointmentCard } from '../../components/journey/Journey.jsx';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Banknote, CalendarDays, CalendarPlus, CheckCheck, ClipboardList, LogIn, MessageSquare, UserX, Video, X } from 'lucide-react';
import { Button, Card, DataTable, EmptyState, Input, InlineAlert, PageHeader, Pagination, Select, StatusBadge, Textarea } from '../../components/ui/index.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { BookingModal, RescheduleModal } from '../../components/care/BookingParts.jsx';
import { ModeBadge, PaymentBadge, RequestBadge } from '../../components/consult/ConsultBadges.jsx';
import { CollectPaymentModal } from '../../components/consult/CollectPaymentModal.jsx';
import { PaymentModal } from '../../components/consult/PaymentModal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocketEvent } from '../../context/RealtimeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorMessage, getMeta, unwrap, sharedGet } from '../../lib/api.js';
import { requestedVisit } from '../../lib/careDirectory.js';
import { formatMoney } from '../../lib/consult.js';
import { formatDayTz, formatTime, todayIn } from '../../lib/format.js';

/**
 * One page, three audiences:
 *  - variant "patient": my own appointments (book / cancel)
 *  - variant "doctor":  my day, with check-in / complete / no-show and links into the chart
 *  - variant "staff":   everyone's appointments (book on behalf, reschedule, check-in, cancel)
 */
export default function AppointmentsPage({ variant, chartBase }) {
  const { identity, can } = useAuth();
  const toast = useToast();
  const activeOrganizationId = identity.activeOrganization?.id;
  const tz = identity.activeOrganization?.timezone ?? 'Asia/Kolkata';
  const [tab, setTab] = useState('upcoming');
  const [date, setDate] = useState(todayIn(tz));
  const [doctorFilter, setDoctorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [params, setParams] = useSearchParams();
  const initialVisit = variant === 'patient' ? requestedVisit(params, activeOrganizationId) : null;
  const [booking, setBooking] = useState(Boolean(initialVisit));
  useEffect(() => { if (initialVisit) setBooking(true); }, [initialVisit, activeOrganizationId]);
  const closeBooking = () => { setBooking(false); if (params.has('book') || params.has('facility')) { const next = new URLSearchParams(params); next.delete('book'); next.delete('facility'); setParams(next, { replace: true }); } }; 
  const [moving, setMoving] = useState(null);
  const [paying, setPaying] = useState(null);
  const [collecting, setCollecting] = useState(null);
  const [cancelling, setCancelling] = useState(null); // appointment being cancelled
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const doctors = useAsync(async () => (variant === 'staff' ? unwrap(await sharedGet('/doctors')) : []), [variant]);

  const { data, loading, error, refetch } = useAsync(async () => {
    if (variant === 'patient' && !activeOrganizationId) return { organizationId: activeOrganizationId, rows: [], meta: null };
    const params = { page, limit: 15 };
    let url = '/appointments';
    if (variant === 'patient') { url = '/me/appointments'; params.when = tab; params.order = tab === 'past' ? 'desc' : 'asc'; }
    else {
      if (tab === 'day') params.date = date; else { params.when = tab; params.order = tab === 'past' ? 'desc' : 'asc'; }
      if (variant === 'doctor') params.doctorUserId = identity.user.id; else if (doctorFilter) params.doctorUserId = doctorFilter;
      if (statusFilter) params.status = statusFilter;
    }
    const res = await api.get(url, { params });
    return { organizationId: activeOrganizationId, rows: unwrap(res), meta: getMeta(res) };
  }, [variant, tab, date, doctorFilter, statusFilter, page, activeOrganizationId]);
  const clinicInfo = useAsync(async () => variant === 'patient' && activeOrganizationId ? unwrap(await sharedGet('/journey/me')).clinic : null, [variant, activeOrganizationId]);
  const currentData = data?.organizationId === activeOrganizationId ? data : null;
  useSocketEvent('consult:update', () => refetch()); // payment, accept/decline, cancel: lists stay current without a reload
  const consultBase = variant === 'patient' ? '/patient' : '/doctor';

  const act = async (fn, okMsg) => {
    setBusy(true);
    try { await fn(); toast.success(okMsg); refetch(); } catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); }
  };
  const setStatus = (a, status, reason) => act(() => api.patch(`/appointments/${a.id}/status`, { status, ...(reason && { reason }) }), `Marked ${status.replace('_', ' ')}`);
  const confirmCancel = async () => {
    await act(() => (variant === 'patient'
      ? api.post(`/me/appointments/${cancelling.id}/cancel`, reason.trim() ? { reason: reason.trim() } : {})
      : api.patch(`/appointments/${cancelling.id}/status`, { status: 'cancelled', ...(reason.trim() && { reason: reason.trim() }) })), 'Appointment cancelled');
    setCancelling(null); setReason('');
  };

  const columns = [
    { key: 'when', header: 'When', cell: (a) => <span className="whitespace-nowrap"><span className="block font-medium tabular-nums">{formatTime(a.start, tz)}</span><span className="text-xs text-ink-muted">{formatDayTz(a.start, tz)}</span></span> },
    ...(variant !== 'patient' ? [{ key: 'patient', header: 'Patient', cell: (a) => <span><span className="block font-medium">{a.patientName}</span><span className="text-xs text-ink-muted">{a.patientMrn}</span></span> }] : []),
    ...(variant !== 'doctor' ? [{ key: 'doctor', header: 'Doctor', hideBelow: 'sm', cell: (a) => a.doctorName }] : []),
    { key: 'reason', header: 'Reason', hideBelow: 'lg', cell: (a) => <span className="line-clamp-1 max-w-[16rem] text-ink-soft">{a.reason || '—'}</span> },
    { key: 'type', header: 'Type / payment', hideBelow: 'sm', cell: (a) => (
      <span className="flex flex-col items-start gap-1"><ModeBadge mode={a.mode} />
        {a.online && a.status === 'scheduled' && a.paymentStatus === 'paid' && <RequestBadge status={a.requestStatus} />}
        {['pending', 'offline_due', 'paid', 'refunded'].includes(a.paymentStatus) && a.status !== 'cancelled' && <PaymentBadge status={a.paymentStatus} />}
        {a.amount > 0 && ['paid', 'refunded', 'offline_due', 'pending'].includes(a.paymentStatus) && <span className="text-xs text-ink-muted">{formatMoney(a.amount)}{a.paymentStatus === 'refunded' ? ' refunded' : ''}</span>}
      </span>) },
    { key: 'status', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (a) => {
      const live = a.status === 'scheduled' || a.status === 'checked_in';
      const past = new Date(a.start) <= new Date();
      return (
        <div className="flex flex-wrap justify-end gap-1.5">
          {variant === 'patient' && a.paymentStatus === 'pending' && a.status === 'scheduled' && <Button size="sm" onClick={() => setPaying(a)}>Pay {formatMoney(a.amount)}</Button>}
          {variant !== 'patient' && can('appointment:manage') && a.paymentStatus === 'offline_due' && ['scheduled', 'checked_in', 'completed'].includes(a.status) && <Button size="sm" variant="secondary" icon={Banknote} onClick={() => setCollecting(a)}>Collect {formatMoney(a.amount)}</Button>}
          {variant !== 'staff' && a.online && a.requestStatus === 'accepted' && live && <Link to={`${consultBase}/consultations/${a.id}`}><Button size="sm" icon={a.mode === 'video' ? Video : MessageSquare}>Join</Button></Link>}
          {variant !== 'staff' && a.online && a.status === 'completed' && <Link to={`${consultBase}/consultations/${a.id}`}><Button size="sm" variant="secondary">View chat</Button></Link>}
          {variant === 'doctor' && a.online && a.requestStatus === 'pending' && a.paymentStatus !== 'pending' && a.status === 'scheduled' && <Link to="/doctor/consultation-requests"><Button size="sm" variant="secondary">Review request</Button></Link>}
          {variant === 'patient' && a.status === 'scheduled' && !past && <>
            <Button size="sm" variant="ghost" onClick={() => setMoving(a)}>Edit</Button>
            <Button size="sm" variant="ghost" icon={X} onClick={() => setCancelling(a)}>Cancel</Button>
          </>}
          {variant === 'doctor' && live && chartBase && <Link to={`${chartBase}/${a.patientId}?appointment=${a.id}`}><Button size="sm" variant="secondary" icon={ClipboardList}>Open chart</Button></Link>}
          {variant !== 'patient' && can('appointment:manage') && a.status === 'scheduled' && !a.online && <Button size="sm" variant="secondary" icon={LogIn} disabled={busy} onClick={() => setStatus(a, 'checked_in')}>Check in</Button>}
          {variant !== 'patient' && live && <Button size="sm" variant="secondary" icon={CheckCheck} disabled={busy} onClick={() => setStatus(a, 'completed')}>Complete</Button>}
          {variant !== 'patient' && can('appointment:manage') && a.status === 'scheduled' && past && <Button size="sm" variant="ghost" icon={UserX} disabled={busy} onClick={() => setStatus(a, 'no_show')}>No-show</Button>}
          {variant === 'staff' && a.status === 'scheduled' && <Button size="sm" variant="ghost" onClick={() => setMoving(a)}>Reschedule</Button>}
          {variant !== 'patient' && can('appointment:manage') && live && <Button size="sm" variant="ghost" icon={X} onClick={() => setCancelling(a)}>Cancel</Button>}
        </div>
      );
    } },
  ];

  const tabs = variant === 'patient' ? [['upcoming', 'Upcoming'], ['past', 'Past']] : [['day', 'By day'], ['upcoming', 'All upcoming'], ['past', 'Past']];
  const canBook = variant === 'patient' || (variant === 'staff' && can('appointment:manage'));

  return (
    <>
      <PageHeader title={variant === 'doctor' ? 'My appointments' : 'Appointments'}
        description={variant === 'patient' ? `Your upcoming and past visits at ${identity.activeOrganization?.name ?? 'your selected provider'}. Switch provider in the header to view its records.` : variant === 'doctor' ? 'Your day at a glance. Times are in the clinic\'s time zone.' : 'Everyone\'s appointments. Book, reschedule or update status.'}
        actions={canBook && <>{variant === 'patient' && <Link to="/patient/hospitals" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-brand">Find another provider</Link>}{variant === 'patient' && !activeOrganizationId ? <Link to="/patient/hospitals" className="rounded-full bg-brand-fill px-4 py-2.5 text-sm font-semibold text-brand-contrast">Book appointment</Link> : <Button icon={CalendarPlus} onClick={() => setBooking(true)}>Book appointment</Button>}</>} />
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-3">
          <div role="tablist" aria-label="Appointment range" className="flex rounded-lg border border-line p-0.5">
            {tabs.map(([key, label]) => (
              <button key={key} role="tab" type="button" aria-selected={tab === key} onClick={() => { setTab(key); setPage(1); }}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition-all ${tab === key ? 'bg-gradient-to-r from-brand-fill to-brand-fill-2 text-brand-contrast shadow-brand' : 'text-ink-soft hover:bg-page'}`}>{label}</button>
            ))}
          </div>
          {tab === 'day' && <Input aria-label="Date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} wrapperClassName="w-44" />}
          {variant === 'staff' && <Select aria-label="Filter by doctor" value={doctorFilter} onChange={(e) => { setDoctorFilter(e.target.value); setPage(1); }} wrapperClassName="w-52" options={[{ value: '', label: 'All doctors' }, ...(doctors.data ?? []).map((d) => ({ value: d.userId, label: d.name }))]} />}
          {variant !== 'patient' && <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} wrapperClassName="w-44" options={[{ value: '', label: 'Any status' }, ...['scheduled', 'checked_in', 'completed', 'cancelled', 'no_show'].map((s) => ({ value: s, label: s.replace('_', ' ') }))]} />}
        </div>
        {variant === 'patient' && currentData?.rows?.length && !loading && !error ? <div className="grid gap-3 p-3 sm:p-5 lg:grid-cols-2">{currentData.rows.map(a => <AppointmentCard key={`${activeOrganizationId}:${a.id}`} appointment={a} clinic={clinicInfo.data || identity.activeOrganization} tz={tz} actions={columns[columns.length - 1].cell(a)}/>)}</div> : <DataTable columns={columns} rows={currentData?.rows} loading={loading || !currentData} error={error} onRetry={refetch} rowKey={(a) => a.id}
          empty={<EmptyState icon={CalendarDays} title={tab === 'day' ? 'No appointments on this day' : `No ${tab} appointments`}
            description={variant === 'patient' ? activeOrganizationId ? 'Book a visit with one of the clinic\'s doctors.' : 'Choose a hospital or clinic to book your first appointment.' : 'Appointments will appear here once booked.'}
            action={canBook && (variant === 'patient' ? <Link to="/patient/hospitals" className="text-sm font-semibold text-brand hover:underline">Browse providers to book</Link> : <Button icon={CalendarPlus} onClick={() => setBooking(true)}>Book appointment</Button>)} />} />}
        <Pagination meta={currentData?.meta} onPage={setPage} />
      </Card>

      {booking && <BookingModal mode={variant === 'patient' ? 'patient' : 'staff'} initialVisitType={initialVisit} onClose={closeBooking} onBooked={(booked) => { closeBooking(); refetch(); if (booked?.paymentStatus === 'pending') setPaying(booked); }} />}
      {collecting && <CollectPaymentModal appointment={collecting} onClose={() => setCollecting(null)} onDone={() => refetch()} />}
      {paying && <PaymentModal appointment={paying} tz={tz} onClose={() => { setPaying(null); refetch(); }} onPaid={() => refetch()} />}
      {moving && <RescheduleModal appointment={moving} patientMode={variant === 'patient'} onClose={() => setMoving(null)} onDone={(updated) => { setMoving(null); refetch(); if (updated?.paymentStatus === 'pending') setPaying(updated); }} />}
      <Modal open={Boolean(cancelling)} onClose={() => { setCancelling(null); setReason(''); }} size="sm" title="Cancel this appointment?"
        description={cancelling ? `${formatDayTz(cancelling.start, tz)}, ${formatTime(cancelling.start, tz)}` : ''}
        footer={<><Button variant="secondary" onClick={() => { setCancelling(null); setReason(''); }}>Keep it</Button><Button variant="danger" loading={busy} onClick={confirmCancel}>Cancel appointment</Button></>}>
        <Textarea label="Reason (optional)" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <InlineAlert tone="info" className="mt-3">The time slot is released immediately for others to book.{cancelling?.paymentStatus === 'paid' ? ` Your payment of ${formatMoney(cancelling.amount)} will be refunded.` : ''}</InlineAlert>
      </Modal>
    </>
  );
}
