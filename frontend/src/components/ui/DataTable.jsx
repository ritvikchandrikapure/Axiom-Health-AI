import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Button } from './Button.jsx';
import { EmptyState, ErrorState, TableSkeleton } from './States.jsx';

export function SearchInput({ value, onChange, placeholder = 'Search', className }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="input-base pl-9" />
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.total, meta.page * meta.limit);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-ink-muted">
      <p>Showing <span className="font-medium text-ink">{from}–{to}</span> of <span className="font-medium text-ink">{meta.total}</span></p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page">Prev</Button>
        <span className="tabular-nums">Page {meta.page} of {meta.totalPages}</span>
        <Button variant="secondary" size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} aria-label="Next page">Next<ChevronRight className="h-4 w-4" /></Button>
      </div>
    </nav>
  );
}

/** columns: [{ key, header, cell?(row), className?, hideBelow? 'sm'|'md'|'lg' }] */
export function DataTable({ columns, rows, loading, error, onRetry, empty, onRowClick, rowKey = (r) => r._id ?? r.id }) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading && !rows?.length) return <TableSkeleton cols={Math.min(columns.length, 5)} />;
  if (!rows?.length) return empty ?? <EmptyState title="Nothing here yet" />;
  const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };
  return (
    <div role="region" aria-label="Data table, scroll horizontally if needed" tabIndex={0} aria-busy={!!loading} className={cn('overflow-x-auto rounded-xl', loading && 'opacity-60 transition-opacity')}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-surface-2/80 text-xs font-semibold text-ink-muted">
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={cn('whitespace-nowrap px-3 py-3 sm:px-5', c.hideBelow && hide[c.hideBelow], c.className)}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={rowKey(row)} className={cn(onRowClick && 'cursor-pointer transition-colors hover:bg-brand-50/70 focus-visible:bg-brand-50/70')}
              onClick={onRowClick ? (e) => { if (!e.target.closest('a,button,input,select,textarea,[role=button]')) onRowClick(row); } : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row); } } : undefined} tabIndex={onRowClick ? 0 : undefined}>
              {columns.map((c) => <td key={c.key} className={cn('px-3 py-3.5 align-middle sm:px-5', c.hideBelow && hide[c.hideBelow], c.className)}>{c.cell ? c.cell(row) : row[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
