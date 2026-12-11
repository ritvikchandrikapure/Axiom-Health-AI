import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Monitor, Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useDismissable } from '../../hooks/useDismissable.js';
import { ACCENTS, ORG_ACCENT } from '../../lib/theme.js';
import { cn } from '../../lib/cn.js';
import { Button, Card, CardBody, CardHeader } from '../ui/index.js';

const MODE_OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** A small preview of each mode, drawn with fixed colours so it looks right whichever theme is active. */
function ModePreview({ mode }) {
  const dark = { page: '#071415', card: '#0C1F21', line: '#1E3A3C', bar: '#2B4A4C' };
  const light = { page: '#F3F6F5', card: '#FFFFFF', line: '#DEE7E5', bar: '#CBDAD7' };
  const Pane = ({ c, className }) => (
    <span className={cn('flex h-full flex-1 flex-col gap-1.5 p-2', className)} style={{ background: c.page }}>
      <span className="h-1.5 w-8 rounded-full" style={{ background: c.bar }} />
      <span className="flex-1 rounded-md border" style={{ background: c.card, borderColor: c.line }}>
        <span className="m-1.5 block h-1.5 w-6 rounded-full bg-brand-fill" />
      </span>
    </span>
  );
  return (
    <span aria-hidden className="flex h-16 w-full overflow-hidden rounded-lg border border-line">
      {mode === 'light' && <Pane c={light} />}
      {mode === 'dark' && <Pane c={dark} />}
      {mode === 'system' && (<><Pane c={light} /><Pane c={dark} /></>)}
    </span>
  );
}

function ModePicker({ compact = false }) {
  const { mode, setMode } = useTheme();
  if (compact) {
    return (
      <div role="radiogroup" aria-label="Colour mode" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {MODE_OPTIONS.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
            className={cn('flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition', mode === value ? 'bg-surface text-brand-700 shadow-card' : 'text-ink-muted hover:text-ink')}>
            <Icon className="h-3.5 w-3.5" aria-hidden />{label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label="Colour mode" className="grid gap-3 sm:grid-cols-3">
      {MODE_OPTIONS.map(({ value, label, icon: Icon }) => (
        <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
          className={cn('group rounded-2xl border p-3 text-left transition', mode === value ? 'border-brand bg-brand-50 ring-2 ring-brand/30' : 'border-line bg-surface hover:border-brand/40')}>
          <ModePreview mode={value} />
          <span className="mt-3 flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-brand" aria-hidden />{label}{mode === value && <Check className="ml-auto h-4 w-4 text-brand" aria-label="Selected" />}</span>
        </button>
      ))}
    </div>
  );
}

function AccentPicker({ showOrganization, size = 'md' }) {
  const { accent, setAccent } = useTheme();
  const options = [...(showOrganization ? [{ key: ORG_ACCENT, label: 'Organization', color: null }] : []), ...ACCENTS];
  return (
    <div role="radiogroup" aria-label="Accent colour" className={cn('flex flex-wrap', size === 'sm' ? 'gap-2' : 'gap-3')}>
      {options.map((o) => {
        const selected = accent === o.key;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={selected} aria-label={o.label} title={o.label} onClick={() => setAccent(o.key)}
            className={cn('relative flex items-center justify-center rounded-full transition ring-offset-2 ring-offset-surface hover:scale-110', size === 'sm' ? 'h-7 w-7' : 'h-10 w-10', selected && 'ring-2 ring-brand')}
            style={o.color ? { background: o.color } : undefined}>
            {o.color === null && <span className="flex h-full w-full items-center justify-center rounded-full border border-dashed border-ink-faint bg-surface-2 text-[10px] font-semibold text-ink-muted">Org</span>}
            {selected && o.color && <Check className="h-4 w-4 text-white" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** Quick switcher for the top bar and sign-in screens. Full controls live in Account → Appearance. */
export function ThemeMenu({ showOrganization = false, showSettingsLink = false, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useDismissable(open, setOpen);
  const { resolvedMode } = useTheme();
  const Icon = resolvedMode === 'dark' ? Moon : Sun;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open} aria-label="Appearance and theme"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition hover:border-brand/40 hover:bg-brand-50 hover:text-brand-700">
        <Icon className="h-[18px] w-[18px]" aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label="Appearance" className={cn('portal-popover absolute z-40 mt-2 w-72 animate-pop rounded-2xl border border-line bg-surface p-4 shadow-pop', align === 'right' ? 'right-0' : 'left-0')}>
          <p className="mb-2 text-sm font-semibold">Appearance</p>
          <ModePicker compact />
          <p className="mb-2 mt-4 text-xs font-medium text-ink-muted">Accent colour</p>
          <AccentPicker showOrganization={showOrganization} size="sm" />
          {showSettingsLink && <Link to="/account" onClick={() => setOpen(false)} className="mt-4 inline-block text-xs font-medium text-brand hover:underline">More options in account settings</Link>}
        </div>
      )}
    </div>
  );
}

/** Full appearance settings, shown on the Account page. Changes apply instantly and are remembered on this device. */
export function AppearanceCard({ showOrganization = false }) {
  const { reset } = useTheme();
  return (
    <Card>
      <CardHeader title="Appearance" description="Choose how the app looks. Saved on this device."
        action={<Button variant="ghost" size="sm" icon={RotateCcw} onClick={reset}>Reset</Button>} />
      <CardBody className="space-y-6">
        <div><p className="mb-3 flex items-center gap-2 text-sm font-medium text-ink-soft"><Sun className="h-4 w-4" aria-hidden />Colour mode</p><ModePicker /></div>
        <div>
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-ink-soft"><Palette className="h-4 w-4" aria-hidden />Accent colour</p>
          <AccentPicker showOrganization={showOrganization} />
          {showOrganization && <p className="mt-3 text-xs text-ink-muted">"Org" uses the brand colour set by your organization.</p>}
        </div>
      </CardBody>
    </Card>
  );
}
