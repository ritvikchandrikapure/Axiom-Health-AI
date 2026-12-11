import { Banknote, CreditCard } from 'lucide-react';
import { formatMoney } from '../../lib/consult.js';
import { cn } from '../../lib/cn.js';

/** In-person visits only: pay the fee online now (slot is held while you pay) or hand it over at the clinic. */
export function PaymentChoice({ value, onChange, fee, disabled }) {
  const options = [
    { id: 'offline', icon: Banknote, title: 'Pay at the clinic', note: `Pay ${formatMoney(fee)} (cash, card or UPI) when you visit` },
    { id: 'online', icon: CreditCard, title: 'Pay online now', note: `Pay ${formatMoney(fee)} securely now to confirm the slot` },
  ];
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">How would you like to pay?</legend>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
        {options.map(({ id, icon: Icon, title, note }) => (
          <label key={id} className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm', value === id ? 'border-brand bg-brand-50' : 'border-line hover:border-brand/60')}>
            <input type="radio" name="paymentMode" className="sr-only" checked={value === id} onChange={() => onChange(id)} />
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
            <span><span className="block font-medium">{title}</span><span className="text-xs text-ink-muted">{note}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
