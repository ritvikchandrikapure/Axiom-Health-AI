import { MessageSquare, Stethoscope, Video } from 'lucide-react';
import { Badge } from '../ui/index.js';
import { MODE_SHORT, PAYMENT_LABEL, PAYMENT_TONE, REQUEST_LABEL, REQUEST_TONE } from '../../lib/consult.js';

const ICON = { chat: MessageSquare, video: Video, in_person: Stethoscope };

export function ModeBadge({ mode }) {
  const Icon = ICON[mode] ?? Stethoscope;
  return <Badge tone={mode === 'in_person' ? 'neutral' : 'brand'}><Icon className="h-3 w-3" aria-hidden />{MODE_SHORT[mode] ?? mode}</Badge>;
}
export const PaymentBadge = ({ status }) => (status ? <Badge dot tone={PAYMENT_TONE[status] ?? 'neutral'}>{PAYMENT_LABEL[status] ?? status}</Badge> : null);
export const RequestBadge = ({ status }) => (status ? <Badge dot tone={REQUEST_TONE[status] ?? 'neutral'}>{REQUEST_LABEL[status] ?? status}</Badge> : null);
