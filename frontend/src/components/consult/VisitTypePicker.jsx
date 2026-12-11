import { MessageSquare, Stethoscope, Video } from 'lucide-react';
import { ALL_MODES, MODE_NOTE, MODE_TITLE } from '../../lib/consult.js';
import { cn } from '../../lib/cn.js';

const ICON = { in_person: Stethoscope, chat: MessageSquare, video: Video };

/**
 * All three visit types are always shown. Types the doctor does not offer (or that the current user may not book)
 * are disabled with the reason, so nobody wonders where "Video" went.
 */
export function VisitTypePicker({ value, onChange, offered = ALL_MODES, allowed = ALL_MODES, disabledNote, onlineNeedsFee }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink-soft">Consultation type</legend>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
        {ALL_MODES.map((m) => {
          const Icon = ICON[m];
          const enabled = offered.includes(m) && allowed.includes(m);
          return (
            <label key={m} className={cn('flex items-start gap-2.5 rounded-lg border p-3 text-sm', enabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-55',
              value === m ? 'border-brand bg-brand-50' : 'border-line', enabled && value !== m && 'hover:border-brand/60')}>
              <input type="radio" name="visitType" className="sr-only" disabled={!enabled} checked={value === m} onChange={() => onChange(m)} />
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
              <span><span className="block font-medium">{MODE_TITLE[m]}</span>
                <span className="text-xs text-ink-muted">{enabled ? MODE_NOTE[m] : (!offered.includes(m) ? (onlineNeedsFee && m !== 'in_person' ? 'Doctor has not set a fee yet' : 'Not offered by this doctor') : disabledNote ?? 'Not available here')}</span></span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
