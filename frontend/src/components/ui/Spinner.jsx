import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export const Spinner = ({ className, label = 'Loading' }) => (
  <Loader2 role="status" aria-label={label} className={cn('h-4 w-4 animate-spin', className)} />
);
