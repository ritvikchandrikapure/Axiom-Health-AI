import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { Button, ErrorState, InlineAlert, Modal, Skeleton } from '../ui/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorCode, getErrorMessage, unwrap } from '../../lib/api.js';
import { MODE_LABEL, PAY_METHODS, formatMoney } from '../../lib/consult.js';
import { formatDayTz, formatTime } from '../../lib/format.js';
import { cn } from '../../lib/cn.js';

function useCountdown(until) {
  const [left, setLeft] = useState(() => (until ? Math.max(0, Math.floor((new Date(until) - Date.now()) / 1000)) : null));
  useEffect(() => {
    if (!until) return undefined;
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(until) - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

/**
 * Demo payment. The amount shown here is calculated by the SERVER from the doctor's fee when the booking was made;
 * nothing the browser sends can change it. No real card data is collected.
 */
export function PaymentModal({ appointment, tz, onClose, onPaid }) {
  const toast = useToast();
  const [method, setMethod] = useState('upi');
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const { data: payment, loading, error: loadError, refetch } = useAsync(async () => unwrap(await api.get(`/me/appointments/${appointment.id}/payment`)), [appointment.id]);
  const left = useCountdown(appointment.paymentDueAt);

  const pay = async () => {
    setBusy(true); setError(null);
    try {
      const res = unwrap(await api.post(`/me/appointments/${appointment.id}/pay`, { method, ...(simulateFailure && { simulate: 'failure' }) }));
      setReceipt(res.payment);
      toast.success('Payment successful');
      onPaid?.(res);
    } catch (err) {
      setError(getErrorMessage(err));
      if (['PAYMENT_EXPIRED', 'PAYMENT_CLOSED'].includes(getErrorCode(err))) onPaid?.();
    } finally { setBusy(false); }
  };

  if (receipt) {
    return (
      <Modal open onClose={onClose} title="Payment successful" footer={<><Button variant="secondary" onClick={onClose}>Close</Button>{appointment.online && <Link to={`/patient/consultations/${appointment.id}`}><Button>Open consultation</Button></Link>}</>}>
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" aria-hidden />
          <div><p className="text-2xl font-semibold">{formatMoney(receipt.amount)}</p><p className="text-sm text-ink-muted">paid to {appointment.doctorName}</p></div>
          <dl className="mx-auto grid max-w-xs grid-cols-2 gap-y-1 text-left text-sm">
            <dt className="text-ink-muted">Receipt</dt><dd className="font-medium">{receipt.receiptNumber}</dd>
            <dt className="text-ink-muted">Reference</dt><dd className="font-medium">{receipt.transactionRef}</dd>
            <dt className="text-ink-muted">Method</dt><dd className="font-medium capitalize">{receipt.method}</dd>
            <dt className="text-ink-muted">Status</dt><dd className="font-medium text-success">Paid</dd>
          </dl>
          <InlineAlert tone="info">{appointment.online ? 'Your request was sent to the doctor. You will be notified when it is accepted, and then you can join.' : 'Your appointment is confirmed. Bring your receipt number to the clinic.'}</InlineAlert>
        </div>
      </Modal>
    );
  }

  const expired = left === 0;
  return (
    <Modal open onClose={onClose} title="Pay for your appointment" description={`${MODE_LABEL[appointment.mode]} with ${appointment.doctorName}`}
      footer={<><Button variant="secondary" onClick={onClose}>Pay later</Button><Button onClick={pay} loading={busy} disabled={loading || !!loadError || expired} icon={CreditCard}>{payment ? `Pay ${formatMoney(payment.amount)}` : 'Pay'}</Button></>}>
      {loadError ? <ErrorState message={loadError} onRetry={refetch} /> : loading ? <Skeleton className="h-40" /> : (
        <div className="space-y-5">
          {error && <InlineAlert>{error}</InlineAlert>}
          <div className="rounded-xl border border-line bg-page p-4">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-ink-muted">Doctor</dt><dd className="font-medium">{appointment.doctorName}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">When</dt><dd className="font-medium">{formatDayTz(appointment.start, tz)}, {formatTime(appointment.start, tz)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Type</dt><dd className="font-medium">{MODE_LABEL[appointment.mode]}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Consultation fee</dt><dd className="font-medium">{formatMoney(payment.amount)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Total payable</dt><dd className="font-semibold text-brand">{formatMoney(payment.amount)}</dd></div>
            </dl>
          </div>
          {left !== null && <p className={cn('text-sm', expired ? 'text-danger' : 'text-ink-muted')}>{expired ? 'The payment window has closed.' : `Your slot is held for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`}</p>}
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink-soft">Payment method</legend>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
              {PAY_METHODS.map((m) => (
                <label key={m.id} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm', method === m.id ? 'border-brand bg-brand-50' : 'border-line hover:border-brand/60')}>
                  <input type="radio" name="method" className="mt-0.5" checked={method === m.id} onChange={() => setMethod(m.id)} />
                  <span><span className="block font-medium">{m.label}</span><span className="text-xs text-ink-muted">{m.hint}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2 rounded-lg bg-warning-50 p-3 text-xs text-warning-ink">
            <p className="flex items-center gap-1.5 font-medium"><ShieldCheck className="h-4 w-4" aria-hidden />Demo payment: no money is charged and no card details are collected.</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} />Simulate a declined payment (for testing)</label>
          </div>
        </div>
      )}
    </Modal>
  );
}
