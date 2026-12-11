import { forwardRef, useId, useState } from 'react';
import { Check, Eye, EyeOff, Circle } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { passwordRules } from '../../lib/validators.js';

/** Label + control + hint/error wiring (aria-describedby / aria-invalid) shared by every input type. */
export function Field({ label, error, hint, required, children, className, htmlFor }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-sm font-medium text-ink-soft">
          {label}{required && <span className="text-danger" aria-hidden> *</span>}
        </label>
      )}
      {children}
      {error ? <p id={`${htmlFor}-err`} role="alert" className="text-xs text-danger">{error}</p>
        : hint ? <p id={`${htmlFor}-hint`} className="text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

const useFieldId = (id) => { const auto = useId(); return id ?? auto; };
const aria = (id, error, hint) => ({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : hint ? `${id}-hint` : undefined });

export const Input = forwardRef(function Input({ label, error, hint, required, className, wrapperClassName, id, ...props }, ref) {
  const fid = useFieldId(id);
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={fid} className={wrapperClassName}>
      <input ref={ref} required={required} className={cn('input-base', error && 'border-danger focus:border-danger focus:ring-danger/25', className)} {...aria(fid, error, hint)} {...props} />
    </Field>
  );
});

export const Textarea = forwardRef(function Textarea({ label, error, hint, required, className, wrapperClassName, id, rows = 3, ...props }, ref) {
  const fid = useFieldId(id);
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={fid} className={wrapperClassName}>
      <textarea ref={ref} rows={rows} className={cn('input-base resize-y', error && 'border-danger', className)} {...aria(fid, error, hint)} {...props} />
    </Field>
  );
});

export const Select = forwardRef(function Select({ label, error, hint, required, options = [], placeholder, className, id, wrapperClassName, ...props }, ref) {
  const fid = useFieldId(id);
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={fid} className={wrapperClassName}>
      <select ref={ref} className={cn('input-base pr-8', error && 'border-danger', className)} {...aria(fid, error, hint)} {...props}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
});

export function Checkbox({ label, error, id, className, ...props }) {
  const fid = useFieldId(id);
  return (
    <div className={className}>
      <label htmlFor={fid} className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-soft">
        <input id={fid} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line bg-surface-2 text-brand focus:ring-brand/40" aria-invalid={error ? true : undefined} {...props} />
        <span>{label}</span>
      </label>
      {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Password input with a show/hide toggle and an optional live checklist of the password policy. */
export const PasswordInput = forwardRef(function PasswordInput({ label = 'Password', error, hint, showRules = false, email = '', value = '', id, autoComplete = 'current-password', ...props }, ref) {
  const [visible, setVisible] = useState(false);
  const fid = useFieldId(id);
  return (
    <div className="space-y-2">
      <Field label={label} error={error} hint={hint} htmlFor={fid}>
        <div className="relative">
          <input ref={ref} type={visible ? 'text' : 'password'} value={value} autoComplete={autoComplete}
            className={cn('input-base pr-10', error && 'border-danger')} {...aria(fid, error, hint)} {...props} />
          <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-ink-muted hover:text-ink">
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>
      {showRules && (
        <ul className="grid gap-1 text-xs sm:grid-cols-2" aria-label="Password requirements">
          {passwordRules(value, email).map((r) => (
            <li key={r.id} className={cn('flex items-center gap-1.5', r.met ? 'text-success' : 'text-ink-muted')}>
              {r.met ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3 w-3" aria-hidden />}{r.label}
              <span className="sr-only">{r.met ? '(met)' : '(not met)'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
