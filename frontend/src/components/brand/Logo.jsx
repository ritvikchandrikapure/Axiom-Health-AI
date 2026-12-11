import { cn } from '../../lib/cn.js';

/** The mark follows the active accent colour, so it matches the rest of the theme. */
export function LogoMark({ className }) {
  return (
    <span aria-hidden className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-fill to-brand-fill-2 shadow-brand', className)}>
      <svg viewBox="0 0 32 32" className="h-full w-full p-1.5">
        <path d="M3 17h6l3-7 5 13 3-8 2 2h7" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Logo({ collapsed = false, inverted = false, className }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      {!collapsed && (
        <span className="leading-tight">
          <span className={cn('block text-base font-bold tracking-tight', inverted ? 'text-white' : 'text-ink')}>AXIOM <span className={inverted ? 'text-glow' : 'text-brand'}>HealthAI</span></span>
        </span>
      )}
    </span>
  );
}
