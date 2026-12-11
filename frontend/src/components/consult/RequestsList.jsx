import { useState } from 'react';
import { Check, Inbox, X } from 'lucide-react';
import { Button, EmptyState, ErrorState, InlineAlert, Modal, Skeleton, Textarea } from '../ui/index.js';
import { ModeBadge } from './ConsultBadges.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocketEvent } from '../../context/RealtimeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { formatMoney } from '../../lib/consult.js';
import { formatDayTz, formatTime } from '../../lib/format.js';

/** Paid online bookings waiting for the doctor's answer. Updates live when a patient pays. `limit` trims it for the dashboard. */
export function RequestsList({ limit = 50, onChanged }) {
  const { identity } = useAuth();
  const toast = useToast();
  const tz = identity.activeOrganization.timezone;
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/consultations/requests', { params: { limit } })), [limit]);
  const [declining, setDeclining] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  useSocketEvent('consult:update', (e) => { if (['request', 'cancelled', 'expired'].includes(e.kind)) refetch(); });

  const respond = async (a, action, body = {}) => {
    setBusy(a.id);
    try {
      await api.post(`/consultations/${a.id}/${action}`, body);
      toast.success(action === 'accept' ? 'Consultation accepted' : 'Request declined and the patient was refunded');
      setDeclining(null); setReason(''); refetch(); onChanged?.();
    } catch (err) { toast.error(getErrorMessage(err)); refetch(); } finally { setBusy(null); }
  };

  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (loading) return <div className="space-y-2 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (!data.length) return <EmptyState icon={Inbox} title="No pending requests" description="When a patient books and pays for a chat or video consultation, it appears here for you to accept." />;
  return (
    <>
      <ul className="divide-y divide-line">
        {data.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium">{a.patientName}<ModeBadge mode={a.mode} /></p>
              <p className="text-sm text-ink-muted">{formatDayTz(a.start, tz)}, {formatTime(a.start, tz)} to {formatTime(a.end, tz)}{a.amount != null ? ` · ${formatMoney(a.amount)} ${a.paymentStatus === 'paid' ? 'paid' : ''}` : ''}</p>
              {a.reason && <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">“{a.reason}”</p>}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={X} disabled={busy === a.id} onClick={() => setDeclining(a)}>Decline</Button>
              <Button size="sm" icon={Check} loading={busy === a.id} onClick={() => respond(a, 'accept')}>Accept</Button>
            </div>
          </li>
        ))}
      </ul>
      <Modal open={!!declining} onClose={() => { setDeclining(null); setReason(''); }} size="sm" title="Decline this request?" description={declining?.patientName}
        footer={<><Button variant="secondary" onClick={() => setDeclining(null)}>Keep it</Button><Button variant="danger" loading={busy === declining?.id} onClick={() => respond(declining, 'decline', reason.trim() ? { reason: reason.trim() } : {})}>Decline and refund</Button></>}>
        <Textarea label="Message to the patient (optional)" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <InlineAlert tone="info" className="mt-3">The patient is refunded automatically and the time slot is released.</InlineAlert>
      </Modal>
    </>
  );
}
