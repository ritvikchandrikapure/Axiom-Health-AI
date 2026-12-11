import { cn } from '../../lib/cn.js';

export const Card = ({ className, children, ...props }) => <section className={cn('card', className)} {...props}>{children}</section>;

export const CardHeader = ({ title, description, action, className }) => (
  <div className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6', className)}>
    <div className="min-w-0">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
    </div>
    {action}
  </div>
);

export const CardBody = ({ className, children }) => <div className={cn('p-4 sm:p-6', className)}>{children}</div>;

export function StatCard({ label, value, hint, icon: Icon, loading }) {
  return (
    <div className="card flex items-center gap-4 p-5">
      {Icon && <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-fill to-brand-fill-2 text-white shadow-brand"><Icon className="h-6 w-6" aria-hidden /></div>}
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        {loading ? <div className="mt-1.5 h-8 w-20 animate-pulse rounded-lg bg-line" /> : <p className="text-3xl font-bold tabular-nums tracking-tight">{value ?? '—'}</p>}
        {hint && !loading && <p className="text-xs text-ink-muted">{hint}</p>}
      </div>
    </div>
  );
}
