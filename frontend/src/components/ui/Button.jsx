import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';
import { Spinner } from './Spinner.jsx';

const variants = {
  primary: 'bg-gradient-to-br from-brand-fill to-brand-fill-2 text-brand-contrast shadow-brand hover:-translate-y-px hover:brightness-110 hover:shadow-brand-strong active:translate-y-0 active:brightness-95 disabled:translate-y-0 disabled:opacity-60 disabled:shadow-none disabled:hover:brightness-100',
  secondary: 'border border-line bg-surface text-ink-soft shadow-sm hover:border-brand/50 hover:bg-brand-50 hover:text-brand-700 disabled:text-ink-faint disabled:hover:border-line disabled:hover:bg-surface',
  ghost: 'text-brand-700 hover:bg-brand-50 hover:text-brand-700 disabled:text-ink-faint',
  danger: 'bg-danger-fill text-white shadow-sm hover:brightness-110 active:brightness-95 disabled:opacity-60',
};
const sizes = { sm: 'h-8 px-3.5 text-xs gap-1.5', md: 'h-10 px-5 text-sm gap-2', lg: 'h-12 px-6 text-sm gap-2' };

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, icon: Icon, children, className, disabled, type = 'button', ...props }, ref,
) {
  return (
    <button
      ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cn('ui-button inline-flex shrink-0 items-center justify-center rounded-full font-medium transition-all duration-200 disabled:cursor-not-allowed', variants[variant], sizes[size], className)}
      {...props}
    >
      {loading ? <Spinner className="h-4 w-4" /> : Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
      {children}
    </button>
  );
});
