import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Video } from 'lucide-react';
import { ModeBadge, PaymentBadge, RequestBadge } from '../../components/consult/ConsultBadges.jsx';
import { PaymentModal } from '../../components/consult/PaymentModal.jsx';
import { Button, Card, DataTable, EmptyState, PageHeader, Pagination, StatusBadge } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocketEvent } from '../../context/RealtimeContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getMeta, unwrap } from '../../lib/api.js';
import { formatMoney } from '../../lib/consult.js';
import { formatDayTz, formatTime } from '../../lib/format.js';

/** Every online consultation with its payment details and saved chat. variant: "patient" | "doctor". */
export default function ConsultationHistory({ variant }) {
  const { identity } = useAuth();
  const tz = identity.activeOrganization.timezone;
  const base = variant === 'doctor' ? '/doctor' : '/patient';
  const [tab, setTab] = useState('all');
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState(null);
  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await api.get('/consultations', { params: { page, limit: 15, ...(tab !== 'all' && { when: tab }) } });
    return { rows: unwrap(res), meta: getMeta(res) };
  }, [tab, page]);
  useSocketEvent('consult:update', () => refetch());

  const columns = [
    { key: 'when', header: 'When', cell: (a) => <span className="whitespace-nowrap"><span className="block font-medium tabular-nums">{formatTime(a.start, tz)}</span><span className="text-xs text-ink-muted">{formatDayTz(a.start, tz)}</span></span> },
    { key: 'peer', header: variant === 'doctor' ? 'Patient' : 'Doctor', cell: (a) => <span className="font-medium">{variant === 'doctor' ? a.patientName : a.doctorName}</span> },
    { key: 'type', header: 'Type', cell: (a) => <ModeBadge mode={a.mode} /> },
    { key: 'status', header: 'Status', cell: (a) => (a.status === 'scheduled' && a.requestStatus === 'pending' && a.paymentStatus !== 'pending' ? <RequestBadge status="pending" /> : <StatusBadge status={a.status} />) },
    { key: 'payment', header: 'Payment', hideBelow: 'md', cell: (a) => (
      <span className="block"><PaymentBadge status={a.paymentStatus} />
        {a.payment?.status === 'paid' && <span className="mt-0.5 block text-xs text-ink-muted">{formatMoney(a.payment.amount)} · {a.payment.receiptNumber}</span>}
        {a.payment?.status === 'refunded' && <span className="mt-0.5 block text-xs text-ink-muted">{formatMoney(a.payment.amount)} refunded</span>}
      </span>) },
    { key: 'msgs', header: 'Chat', hideBelow: 'lg', cell: (a) => <span className="inline-flex items-center gap-1 text-ink-soft"><MessageSquare className="h-3.5 w-3.5" />{a.messageCount}</span> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (a) => {
      const open = a.requestStatus === 'accepted' && ['scheduled', 'checked_in'].includes(a.status);
      return (
        <div className="flex justify-end gap-1.5">
          {variant === 'patient' && a.paymentStatus === 'pending' && a.status === 'scheduled' && <Button size="sm" onClick={() => setPaying(a)}>Pay {formatMoney(a.amount)}</Button>}
          {open && <Link to={`${base}/consultations/${a.id}`}><Button size="sm" icon={a.mode === 'video' ? Video : MessageSquare}>Join</Button></Link>}
          {!open && (a.messageCount > 0 || a.status === 'completed') && <Link to={`${base}/consultations/${a.id}`}><Button size="sm" variant="secondary">View chat</Button></Link>}
        </div>
      );
    } },
  ];

  return (
    <>
      <PageHeader title="Consultations" description={variant === "patient" ? `Online consultations at ${identity.activeOrganization.name}. Switch provider in the header to view other records.` : "Your online consultations, payments and saved chats."} actions={variant === "patient" && <Link to="/patient/hospitals" className="rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white">Find online consultations</Link>} />
      <Card>
        <div className="flex border-b border-line px-5 py-3">
          <div role="tablist" aria-label="Range" className="flex rounded-lg border border-line p-0.5">
            {[['all', 'All'], ['upcoming', 'Upcoming'], ['past', 'Past']].map(([k, label]) => (
              <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => { setTab(k); setPage(1); }}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition-all ${tab === k ? 'bg-gradient-to-r from-brand-fill to-brand-fill-2 text-brand-contrast shadow-brand' : 'text-ink-soft hover:bg-page'}`}>{label}</button>
            ))}
          </div>
        </div>
        <DataTable columns={columns} rows={data?.rows} loading={loading} error={error} onRetry={refetch} rowKey={(a) => a.id}
          empty={<EmptyState icon={Video} title="No online consultations yet" description={variant === 'patient' ? 'Book a chat or video consultation from Appointments.' : 'Paid online bookings will appear here.'}
            action={variant === 'patient' && <Link to="/patient/hospitals"><Button>Book a consultation</Button></Link>} />} />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {paying && <PaymentModal appointment={paying} tz={tz} onClose={() => setPaying(null)} onPaid={() => refetch()} />}
    </>
  );
}
