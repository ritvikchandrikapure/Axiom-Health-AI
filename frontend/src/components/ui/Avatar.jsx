import { cn } from '../../lib/cn.js';
import { initials } from '../../lib/format.js';

export const Avatar = ({ person, size = 'md', className }) => (
  <span aria-hidden className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-brand-50 font-semibold text-brand-700 ring-1 ring-brand-100', size === 'sm' ? 'h-8 w-8 text-xs' : 'h-9 w-9 text-sm', className)}>{initials(person)}</span>
);
