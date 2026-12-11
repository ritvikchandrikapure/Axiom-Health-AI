import { cn } from '../../lib/cn.js';

const tones = {
  neutral: 'bg-surface-2 text-ink-soft ring-line',
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  success: 'bg-success-50 text-success ring-success/20',
  warning: 'bg-warning-50 text-warning-ink ring-warning/30',
  danger: 'bg-danger-50 text-danger ring-danger/20',
};
export const Badge = ({ tone = 'neutral', dot = false, children, className }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
    {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}{children}
  </span>
);

const STATUS_TONE = { active: 'success', trial: 'brand', deactivated: 'warning', suspended: 'danger', closed: 'neutral', invited: 'warning', inactive: 'neutral', pending_verification: 'warning', success: 'success', failure: 'danger', scheduled: 'brand', checked_in: 'warning', completed: 'success', cancelled: 'neutral', no_show: 'danger', draft: 'warning', signed: 'success', issued: 'success' };
export const StatusBadge = ({ status }) => <Badge dot tone={STATUS_TONE[status] ?? 'neutral'} className="capitalize">{String(status).replace(/_/g, ' ')}</Badge>;
