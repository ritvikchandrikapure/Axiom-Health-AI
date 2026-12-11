import { Link } from 'react-router-dom';
import { Bot, Building2, ShieldCheck } from 'lucide-react';
import { Logo } from '../../components/brand/Logo.jsx';
import { ThemeMenu } from '../../components/theme/ThemeControls.jsx';

/** The one expressive moment in the product: an ECG trace that draws itself once when the page opens. */
function Trace() {
  const d = 'M0 70h140l24-46 34 92 30-70 18 24h354';
  const style = { stroke: 'rgb(var(--glow-rgb))' };
  return (
    <svg viewBox="0 0 600 120" className="w-full" aria-hidden fill="none">
      <path d={d} pathLength="1" strokeDasharray="1" className="animate-draw" style={style} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity=".16" />
      <path d={d} pathLength="1" strokeDasharray="1" className="animate-draw" style={style} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const POINTS = [
  { icon: Building2, text: "Every organization's data is kept separate" },
  { icon: ShieldCheck, text: 'Access follows each person’s role' },
  { icon: Bot, text: 'AI help with safety checks built in' },
];

export function AuthShell({ title, subtitle, children, footer, wide = false }) {
  return (
    <div className="grid min-h-screen lg:h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:overflow-hidden">
      <aside className="relative hidden h-dvh flex-col justify-between overflow-hidden bg-navy p-12 text-white lg:sticky lg:top-0 lg:flex">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(90% 60% at 10% 0%, rgb(var(--brand-fill-rgb) / 0.55), transparent 65%), radial-gradient(70% 50% at 100% 100%, rgb(var(--glow-rgb) / 0.22), transparent 70%)' }} />
        <Logo inverted className="relative" />
        <div className="relative space-y-9">
          <div>
            <h2 className="max-w-md text-4xl font-bold leading-[1.15] tracking-tight text-white">Intelligent Healthcare.<br />Connected Future.</h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-navy-300">One secure platform for hospitals, clinics, doctors and patients.</p>
          </div>
          <ul className="space-y-3">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-white/90">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15"><Icon className="h-[18px] w-[18px] text-glow" aria-hidden /></span>{text}
              </li>
            ))}
          </ul>
          <Trace />
        </div>
        <p className="relative text-xs text-navy-300">© {new Date().getFullYear()} Axiom TechGuru Pvt. Ltd. </p>
      </aside>
      <main className="relative flex min-h-screen items-center justify-center px-4 py-12 sm:px-8 lg:h-dvh lg:min-h-0 lg:flex-col lg:justify-start lg:overflow-y-auto">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6"><ThemeMenu /></div>
        <div className={`${wide ? 'w-full max-w-xl' : 'w-full max-w-md'} lg:my-auto`}>
          <div className="mb-8 lg:hidden"><Logo /></div>
          <div className="card p-6 sm:p-8">
            <h1 className="text-2xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
          <Link to="/emergency" className="mt-4 block text-center text-sm font-semibold text-danger underline">Emergency assistance · Call 112</Link>
          {footer && <div className="mt-6 text-center text-sm leading-7 text-ink-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export const AuthLink = ({ to, children }) => <Link to={to} className="font-medium text-brand hover:text-brand-700 hover:underline">{children}</Link>;
