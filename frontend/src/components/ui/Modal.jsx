import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Button } from './Button.jsx';

const FOCUSABLE = 'a[href],button,textarea,input,select,[tabindex]';
const focusable = (panel) => [...(panel?.querySelectorAll(FOCUSABLE) ?? [])].filter(el => !el.matches(':disabled,[tabindex="-1"],input[type=hidden]') && el.getClientRects().length && !el.closest('[inert],[aria-hidden="true"]'));

export function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissible = true }) {
  const panel = useRef(null);
  const lastFocus = useRef(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  }, [onClose, dismissible]);

  useEffect(() => {
    if (!open) return undefined;
    lastFocus.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (focusable(panel.current)[0] ?? panel.current)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && dismissibleRef.current) onCloseRef.current?.();
      if (e.key === 'Tab' && panel.current) { // keep focus inside the dialog
        const items = focusable(panel.current);
        if (!items.length) { e.preventDefault(); panel.current.focus(); return; }
        const first = items[0]; const last = items[items.length - 1];
        if (!panel.current.contains(document.activeElement) || document.activeElement === panel.current) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      lastFocus.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose?.(); }}>
      <div ref={panel} role="dialog" tabIndex={-1} aria-modal="true" aria-label={title}
        className={cn('flex max-h-[92dvh] w-full animate-pop flex-col rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl', widths[size])}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}</div>
          {dismissible && <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 hover:text-ink"><X className="h-4 w-4" /></button>}
        </div>
        <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-2/70 px-5 py-3.5 sm:rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', tone = 'primary', loading, children }) {
  return (
    <Modal open={open} onClose={loading ? undefined : onClose} title={title} size="sm" dismissible={!loading}
      footer={<><Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button></>}>
      {message && <p className="text-sm text-ink-soft">{message}</p>}
      {children}
    </Modal>
  );
}
