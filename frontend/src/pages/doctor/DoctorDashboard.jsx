import { WorkspaceHero } from '../../components/layout/WorkspaceHero.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Inbox, MessageSquare, Users, Video, Stethoscope } from 'lucide-react';
import { ModeBadge } from '../../components/consult/ConsultBadges.jsx';
import { RequestsList } from '../../components/consult/RequestsList.jsx';
import { Button, Card, CardHeader, EmptyState, ErrorState, StatCard, StatusBadge, TableSkeleton } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocketEvent } from '../../context/RealtimeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorMessage, getMeta, unwrap } from '../../lib/api.js';
import { formatTime, todayIn } from '../../lib/format.js';

export default function DoctorDashboard() {
  const { identity, can } = useAuth();
  const tz = identity.activeOrganization.timezone;
  const day = useAsync(async () => {
    const res = await api.get('/appointments', { params: { doctorUserId: identity.user.id, date: todayIn(tz), limit: 50 } });
    return { rows: res.data.data, total: getMeta(res).total };
  });
  const online = useAsync(async () => unwrap(await api.get('/consultations', { params: { when: 'upcoming', limit: 20 } })));
  const requests = useAsync(async () => { const res = await api.get('/consultations/requests', { params: { limit: 1 } }); return getMeta(res).total; });
  const profile = useAsync(async () => unwrap(await api.get(`/doctors/${identity.user.id}/profile`)));
  const toast = useToast();
  const [togglingAvailability, setToggling] = useState(false);
  useSocketEvent('consult:update', () => { online.refetch(); requests.refetch(); });
  const setAccepting = async (value) => {
    setToggling(true);
    try { await api.put(`/doctors/${identity.user.id}/profile`, { acceptingAppointments: value }); toast.success(value ? 'You are accepting appointments' : 'New bookings are paused'); profile.refetch(); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setToggling(false); }
  };
  const confirmedOnline = (online.data ?? []).filter((a) => a.requestStatus === 'accepted' && ['scheduled', 'checked_in'].includes(a.status));
  const patients = useAsync(async () => { const res = await api.get('/patients', { params: { limit: 1 } }); return getMeta(res).total; });
  const waiting = day.data?.rows.filter((a) => a.status === 'checked_in').length;
  return (
    <>
      <WorkspaceHero eyebrow="CLINICAL WORKSPACE" title={`Good day, Dr. ${identity.user.lastName}`} description={identity.activeOrganization.name} icon={Stethoscope} actions={[['appointment:read','/doctor/appointments','Appointments'],['appointment:manage','/doctor/schedule','My schedule'],['clinical:write','/doctor/consultations','Consultations']].filter(([p])=>can(p)).map(([,to,label])=>({to,label}))}/>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Consultation requests" value={requests.data} hint="Awaiting your answer" icon={Inbox} loading={requests.loading} />
          <StatCard label="Appointments today" value={day.data?.total} icon={CalendarDays} loading={day.loading} />
          <StatCard label="Waiting now" value={waiting} hint="Checked in" icon={Users} loading={day.loading} />
          <StatCard label="Patients in organization" value={patients.data} icon={Users} loading={patients.loading} />
        </div>
        {profile.data && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div><p className="font-medium">{profile.data.acceptingAppointments ? 'You are accepting new appointments' : 'New bookings are paused'}</p>
              <p className="text-ink-muted">Offering: {profile.data.consultationModes.map((m) => ({ in_person: 'in-person', chat: 'chat', video: 'video' }[m])).join(', ')} · Fee ₹{profile.data.consultationFee} · <Link to="/doctor/schedule" className="text-brand hover:underline">Edit schedule and visit types</Link></p></div>
            <Button size="sm" variant="secondary" loading={togglingAvailability} onClick={() => setAccepting(!profile.data.acceptingAppointments)}>{profile.data.acceptingAppointments ? 'Pause bookings' : 'Resume bookings'}</Button>
          </Card>
        )}
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader title="Consultation requests" description="Paid online bookings waiting for you" action={<Link to="/doctor/consultation-requests" className="text-sm font-medium text-brand hover:underline">View all</Link>} />
            <RequestsList limit={5} onChanged={() => { requests.refetch(); online.refetch(); }} />
          </Card>
          <Card>
            <CardHeader title="Upcoming online consultations" action={<Link to="/doctor/consultations" className="text-sm font-medium text-brand hover:underline">History</Link>} />
            {online.error ? <ErrorState message={online.error} onRetry={online.refetch} /> : online.loading ? <TableSkeleton rows={3} cols={3} /> : !confirmedOnline.length ? <EmptyState icon={Video} title="No confirmed consultations" description="Accepted chat and video consultations appear here with a Join button." /> : (
              <ul className="divide-y divide-line">{confirmedOnline.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{a.patientName}</p><p className="text-xs text-ink-muted">{new Date(a.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', timeZone: tz })}</p></div>
                  <ModeBadge mode={a.mode} />
                  <Link to={`/doctor/consultations/${a.id}`}><Button size="sm" icon={a.mode === 'video' ? Video : MessageSquare}>Join</Button></Link>
                </li>))}</ul>
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title="Today's schedule" action={can('appointment:read') && <Link to="/doctor/appointments" className="text-sm font-medium text-brand hover:underline">Open appointments</Link>} />
          {day.error ? <ErrorState message={day.error} onRetry={day.refetch} /> : day.loading ? <TableSkeleton rows={4} cols={3} /> : !day.data.rows.length ? <EmptyState icon={CalendarDays} title="Nothing booked today" description="Set your working hours under My schedule so patients can book you." /> : (
            <ul className="divide-y divide-line">{day.data.rows.map((a) => (
              <li key={a.id} className="flex items-center gap-4 px-5 py-3 text-sm"><span className="w-16 font-medium tabular-nums">{formatTime(a.start, tz)}</span>
                <Link to={`/doctor/patients/${a.patientId}?appointment=${a.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-brand">{a.patientName}<span className="ml-2 font-normal text-ink-muted">{a.reason}</span></Link><StatusBadge status={a.status} /></li>))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
