import { useState } from 'react';
import { FileClock } from 'lucide-react';
import { Card, DataTable, EmptyState, Pagination, PageHeader, Select, StatusBadge, Badge } from '../../components/ui/index.js';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getMeta } from '../../lib/api.js';
import { formatDateTime, fullName } from '../../lib/format.js';

const CATEGORY_OPTIONS = (includePhi) => [
  { value: '', label: 'All categories' }, { value: 'auth', label: 'Sign-in and security' }, { value: 'admin', label: 'Administration' },
  ...(includePhi ? [{ value: 'phi', label: 'Patient data access' }] : []), { value: 'system', label: 'System' },
];

/** Shared by Hospital Admin (organization audit) and Super Admin (platform audit; PHI events never appear there). */
export default function AuditLogPage({ endpoint, title, description, includePhi }) {
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await api.get(endpoint, { params: { page, limit: 20, ...(category && { category }) } });
    return { rows: res.data.data, meta: getMeta(res) };
  }, [endpoint, page, category]);

  const columns = [
    { key: 'when', header: 'When', cell: (r) => <time dateTime={r.createdAt} className="whitespace-nowrap text-ink-soft">{formatDateTime(r.createdAt)}</time> },
    { key: 'action', header: 'Action', cell: (r) => <span className="font-medium">{r.action}</span> },
    { key: 'actor', header: 'Who', hideBelow: 'sm', cell: (r) => (r.actorUserId?.firstName ? <span>{fullName(r.actorUserId)}<span className="block text-xs text-ink-muted">{r.actorRole}</span></span> : <span className="text-ink-muted">Anonymous</span>) },
    { key: 'category', header: 'Category', hideBelow: 'md', cell: (r) => <Badge tone={r.category === 'phi' ? 'warning' : 'neutral'}>{r.category}</Badge> },
    { key: 'ip', header: 'IP address', hideBelow: 'lg', cell: (r) => <span className="text-ink-muted">{r.ip ?? '—'}</span> },
    { key: 'outcome', header: 'Result', cell: (r) => <StatusBadge status={r.outcome} /> },
  ];

  return (
    <>
      <PageHeader title={title} description={description} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <Select aria-label="Filter by category" options={CATEGORY_OPTIONS(includePhi)} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} wrapperClassName="w-56" />
        </div>
        <DataTable columns={columns} rows={data?.rows} loading={loading} error={error} onRetry={refetch}
          empty={<EmptyState icon={FileClock} title="No activity recorded" description="Events appear here as people use the platform." />} />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
    </>
  );
}
