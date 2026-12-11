import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { Button, InlineAlert, Modal } from '../ui/index.js';
import { useToast } from '../../context/ToastContext.jsx';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { formatMoney } from '../../lib/consult.js';
import { cn } from '../../lib/cn.js';

const METHODS = [['cash', 'Cash'], ['card', 'Card'], ['upi', 'UPI']];

/** Reception / doctor: record the fee received at the clinic. Issues a receipt and marks the appointment paid. */
export function CollectPaymentModal({ appointment, onClose, onDone }) {
  const toast = useToast();
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const collect = async () => {
    setBusy(true); setError(null);
    try {
      const res = unwrap(await api.post(`/appointments/${appointment.id}/payment/collect`, { method }));
      setReceipt(res.payment); toast.success('Payment recorded'); onDone?.(res);
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} size="sm" title={receipt ? 'Payment recorded' : 'Collect payment'} description={`${appointment.patientName} · ${appointment.doctorName}`}
      footer={receipt ? <Button onClick={onClose}>Done</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Banknote} loading={busy} onClick={collect}>Received {formatMoney(appointment.amount)}</Button></>}>
      {receipt ? (
        <div className="space-y-2 text-center text-sm">
          <p className="text-2xl font-semibold">{formatMoney(receipt.amount)}</p>
          <p className="text-ink-muted">Receipt <span className="font-medium text-ink">{receipt.receiptNumber}</span> · {receipt.method?.toUpperCase()}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {error && <InlineAlert>{error}</InlineAlert>}
          <p className="text-sm">Amount due: <span className="font-semibold">{formatMoney(appointment.amount)}</span></p>
          <fieldset><legend className="mb-1.5 text-sm font-medium text-ink-soft">Received by</legend>
            <div className="flex gap-2" role="radiogroup">{METHODS.map(([id, label]) => (
              <label key={id} className={cn('flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium', method === id ? 'border-brand bg-brand-50' : 'border-line hover:border-brand/60')}>
                <input type="radio" name="collect" className="sr-only" checked={method === id} onChange={() => setMethod(id)} />{label}</label>))}</div>
          </fieldset>
          <p className="text-xs text-ink-muted">Only confirm after you have actually received the money.</p>
        </div>
      )}
    </Modal>
  );
}
