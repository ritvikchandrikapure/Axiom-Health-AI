import { AlertTriangle, Inbox } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Button } from './Button.jsx';

export const Skeleton = ({ className }) => <div aria-hidden className={cn('animate-pulse rounded-lg bg-line/70', className)} />;

export const TableSkeleton = ({ rows = 6, cols = 4 }) => (
  <div className="divide-y divide-line" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, r) => (
      <div key={r} className="flex items-center gap-4 px-5 py-3.5">
        {Array.from({ length: cols }, (_, c) => <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-1/4' : 'w-1/6')} />)}
      </div>
    ))}
  </div>
);

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand ring-8 ring-brand-50/50"><Icon className="h-7 w-7" aria-hidden /></div>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, title = 'We could not load this' }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger-50 text-danger ring-8 ring-danger-50/50"><AlertTriangle className="h-7 w-7" aria-hidden /></div>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{message}</p>
      {onRetry && <Button variant="secondary" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export const InlineAlert = ({ tone = 'danger', children, className }) => (
  <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-xl border px-3.5 py-3 text-sm',
    tone === 'danger' && 'border-danger/30 bg-danger-50 text-danger',
    tone === 'success' && 'border-success/30 bg-success-50 text-success',
    tone === 'info' && 'border-brand-100 bg-brand-50 text-brand-700',
    tone === 'warning' && 'border-warning/40 bg-warning-50 text-warning-ink', className)}>{children}</div>
);
