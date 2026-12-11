import { useState } from 'react';
import { Building2, PauseCircle, PlayCircle } from 'lucide-react';
import { Button, Card, ConfirmDialog, DataTable, EmptyState, InlineAlert, Modal, PageHeader, Pagination, SearchInput, Select, StatusBadge, Textarea } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getErrorMessage, getMeta, unwrap } from '../../lib/api.js';
import { formatDate } from '../../lib/format.js';
import { suspendSchema } from '../../lib/validators.js';

const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...['trial', 'active', 'deactivated', 'suspended', 'closed'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))];

function SuspendModal({ org, onClose, onDone }) {
  const toast = useToast();
  const form = useForm({
    schema: suspendSchema, initial: { reason: '' },
    onSubmit: async ({ reason }) => { await api.patch(`/platform/organizations/${org._id}/status`, { status: 'suspended', reason }); toast.success(`${org.name} suspended`); onDone(); },
  });
  return (
    <Modal open onClose={onClose} size="sm" title={`Suspend ${org.name}?`} description="Blocks new bookings and staff access. Patients keep read-only history."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={form.handleSubmit} loading={form.submitting}>Suspend organization</Button></>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-3">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <Textarea label="Reason (recorded in the audit log)" required {...form.bind('reason')} />
      </form>
    </Modal>
  );
}

export default function OrganizationsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [suspending, setSuspending] = useState(null);
  const [reactivating, setReactivating] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useDebounce(search.trim(), 300);
  const manage = can('platform:organizations:manage');

  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await api.get('/platform/organizations', { params: { page, limit: 15, ...(q && { search: q }), ...(status && { status }) } });
    return { rows: unwrap(res), meta: getMeta(res) };
  }, [page, q, status]);

  const reactivate = async () => {
    setBusy(true);
    try { await api.patch(`/platform/organizations/${reactivating._id}/status`, { status: 'active' }); toast.success(`${reactivating.name} reactivated`); setReactivating(null); refetch(); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); }
  };

  const columns = [
    { key: 'name', header: 'Organization', cell: (o) => <span><span className="block font-medium">{o.name}</span><span className="text-xs text-ink-muted">{o.slug}</span></span> },
    { key: 'type', header: 'Type', hideBelow: 'md', cell: (o) => (
      <span className="capitalize">{typeof o.type === 'string' && o.type.trim() ? o.type.replaceAll('_', ' ') : 'Not specified'}</span>
    ) },
    { key: 'members', header: 'Active members', hideBelow: 'sm', cell: (o) => o.activeMembers },
    { key: 'created', header: 'Created', hideBelow: 'lg', cell: (o) => {
      const value = o.createdAt;
      const isDate = (typeof value === 'string' || typeof value === 'number') && Number.isFinite(new Date(value).getTime());
      return isDate ? formatDate(value) : '—';
    } },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
    ...(manage ? [{ key: 'actions', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (o) => (
      ['suspended','deactivated'].includes(o.status)
        ? <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" size="sm" icon={PlayCircle} onClick={() => setReactivating(o)}>Reactivate</Button>{o.status === 'deactivated' && <Button variant="ghost" size="sm" icon={PauseCircle} onClick={() => setSuspending(o)}>Suspend</Button>}</div>
        : o.status === 'closed' ? null
          : <Button variant="ghost" size="sm" icon={PauseCircle} onClick={() => setSuspending(o)}>Suspend</Button>) }] : []),
  ];

  return (
    <>
      <PageHeader title="Organizations" description="Hospitals, clinics and other healthcare organizations on the platform." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, code or email" className="w-full sm:w-80" />
          <Select aria-label="Filter by status" options={STATUS_OPTIONS} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} wrapperClassName="w-44" />
        </div>
        <DataTable columns={columns} rows={data?.rows} loading={loading} error={error} onRetry={refetch}
          empty={<EmptyState icon={Building2} title="No organizations found" description={q || status ? 'Try a different search or filter.' : 'Organizations appear here when they register.'} />} />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {suspending && <SuspendModal org={suspending} onClose={() => setSuspending(null)} onDone={() => { setSuspending(null); refetch(); }} />}
      <ConfirmDialog open={Boolean(reactivating)} onClose={() => setReactivating(null)} onConfirm={reactivate} loading={busy} title={`Reactivate ${reactivating?.name}?`} confirmLabel="Reactivate"
        message="The facility will become available for bookings again. Existing staff and patient membership restrictions still apply." />
    </>
  );
}
