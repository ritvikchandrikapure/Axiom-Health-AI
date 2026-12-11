import { useState } from 'react';
import { CalendarClock, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, DataTable, EmptyState, PageHeader } from '../../components/ui/index.js';
import { ScheduleEditor } from '../../components/care/BookingParts.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, unwrap, sharedGet } from '../../lib/api.js';
import { DAY_NAMES } from '../../lib/format.js';

const bookingLabels = { account_unavailable: 'Account not active', schedule_missing: 'Needs schedule', paused: 'Paused', invalid_schedule: 'Invalid schedule', visit_unavailable: 'No visit type' };
const summary = (windows = []) => {
  const days = [...new Set(windows.map((w) => w.day))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return days.length ? days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ') : 'No hours set';
};

/** Hospital/reception: every doctor in the organization and their schedule. */
export function DoctorsPage() {
  const { can } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await sharedGet('/doctors')));
  const [editing, setEditing] = useState(null);
  const columns = [
    { key: 'name', header: 'Doctor', cell: (d) => <span><span className="block font-medium">{d.name}</span><span className="text-xs text-ink-muted">{d.specialty ?? 'Specialty not set'}</span></span> },
    { key: 'hours', header: 'Works', hideBelow: 'sm', cell: (d) => <span className="text-ink-soft">{summary(d.weeklyAvailability)}</span> },
    { key: 'slot', header: 'Visit length', hideBelow: 'md', cell: (d) => (d.hasProfile ? `${d.slotMinutes} min` : '—') },
    { key: 'fee', header: 'Fee', hideBelow: 'md', cell: (d) => (d.hasProfile ? `₹${d.consultationFee}` : '—') },
    { key: 'status', header: 'Bookable', cell: (d) => (d.bookingStatus === 'bookable' ? <Badge tone="success">Yes</Badge> : <Badge tone="warning">{bookingLabels[d.bookingStatus] ?? 'Check schedule'}</Badge>) },
    ...(can('appointment:manage') ? [{ key: 'a', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (d) => <Button size="sm" variant="secondary" icon={CalendarClock} onClick={() => setEditing(d)}>Edit schedule</Button> }] : []),
  ];
  return (
    <>
      <PageHeader title="Doctors" description="Set working hours and enable bookings. Doctors must have an eligible account and an active membership. If an account is not active, check the invitation or verification in Team." />
      <Card>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={refetch} rowKey={(d) => d.userId}
          empty={<EmptyState icon={Stethoscope} title="No doctors yet" description="Invite a team member with the Doctor role from the Team page." />} />
      </Card>
      {editing && <ScheduleEditor doctor={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refetch(); }} />}
    </>
  );
}

/** A doctor's own schedule. */
export function MySchedulePage() {
  const { identity } = useAuth();
  const me = { userId: identity.user.id, name: `${identity.user.firstName} ${identity.user.lastName}` };
  const { data, loading, refetch } = useAsync(async () => unwrap(await api.get(`/doctors/${me.userId}/profile`)));
  const [editing, setEditing] = useState(false);
  return (
    <>
      <PageHeader title="My schedule" description="Your working hours decide when patients can book you."
        actions={<Button icon={CalendarClock} onClick={() => setEditing(true)}>Edit schedule</Button>} />
      <Card className="max-w-2xl">
        {loading ? <div className="h-32 animate-pulse rounded-xl bg-line/60" /> : !data?.weeklyAvailability?.length ? (
          <EmptyState icon={CalendarClock} title="No working hours yet" description="Add your weekly hours so patients can book appointments with you." action={<Button onClick={() => setEditing(true)}>Set working hours</Button>} />
        ) : (
          <ul className="divide-y divide-line">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const rows = data.weeklyAvailability.filter((w) => w.day === d);
              return <li key={d} className="flex items-center justify-between px-5 py-3 text-sm"><span className="font-medium">{DAY_NAMES[d]}</span><span className={rows.length ? 'text-ink-soft' : 'text-ink-faint'}>{rows.length ? rows.map((w) => `${w.start} to ${w.end}`).join(' · ') : 'Not working'}</span></li>;
            })}
          </ul>
        )}
      </Card>
      {editing && <ScheduleEditor doctor={me} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refetch(); }} />}
    </>
  );
}
