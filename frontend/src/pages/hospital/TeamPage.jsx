import { useMemo, useState } from 'react';
import { UserCog, UserPlus } from 'lucide-react';
import { Badge, Button, Card, DataTable, EmptyState, InlineAlert, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatusBadge } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getMeta, unwrap } from '../../lib/api.js';
import { formatDateTime, fullName, roleLabel } from '../../lib/format.js';
import { inviteSchema } from '../../lib/validators.js';

/** Roles the current user may hand out: org admins (role:assign_any) any; delegates only roles within their own permissions. (Server enforces too.) */
function useAssignableRoles(identity) {
  const { data } = useAsync(async () => unwrap(await api.get('/roles')));
  return useMemo(() => (data ?? []).filter((r) => r.key !== 'patient' && (identity.permissions.includes('role:assign_any') || r.permissions.every((p) => identity.permissions.includes(p)))), [data, identity.permissions]);
}

function InviteModal({ roles, onClose, onDone }) {
  const toast = useToast();
  const form = useForm({
    schema: inviteSchema, initial: { firstName: '', lastName: '', email: '', phone: '', roleKey: '' },
    onSubmit: async (v) => { await api.post('/organization/members', { ...v, phone: v.phone || undefined }); toast.success(`Invitation sent to ${v.email}`); onDone(); },
  });
  return (
    <Modal open onClose={onClose} title="Invite a team member" description="They receive an email to set their password and join your organization."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={form.handleSubmit} loading={form.submitting}>Send invitation</Button></>}>
      <form onSubmit={form.handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {form.formError && <InlineAlert className="sm:col-span-2">{form.formError}</InlineAlert>}
        <Input label="First name" required {...form.bind('firstName')} />
        <Input label="Last name" required {...form.bind('lastName')} />
        <Input label="Email" type="email" required wrapperClassName="sm:col-span-2" {...form.bind('email')} />
        <Input label="Phone (optional)" type="tel" {...form.bind('phone')} />
        <Select label="Role" required placeholder="Choose a role" options={roles.map((r) => ({ value: r.key, label: r.name }))} hint={roles.length === 0 ? 'Loading roles…' : 'Only roles within your own access are listed.'} {...form.bind('roleKey')} />
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

function EditModal({ member, roles, onClose, onDone }) {
  const toast = useToast();
  const [roleKey, setRoleKey] = useState(member.roleKey);
  const [status, setStatus] = useState(member.status);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const options = roles.some((r) => r.key === member.roleKey) ? roles : [{ key: member.roleKey, name: roleLabel(member.roleKey, roles) }, ...roles];
  const save = async () => {
    const body = { ...(roleKey !== member.roleKey && { roleKey }), ...(status !== member.status && { status }) };
    if (!Object.keys(body).length) return onClose();
    setSaving(true); setError(null);
    try { await api.patch(`/organization/members/${member.membershipId}`, body); toast.success('Member updated'); onDone(); }
    catch (err) { setError(err.response?.data?.error?.message ?? 'Could not save changes'); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={fullName(member)} description={member.email}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Save changes</Button></>}>
      <div className="space-y-4">
        {error && <InlineAlert>{error}</InlineAlert>}
        <Select label="Role" options={options.map((r) => ({ value: r.key, label: r.name }))} value={roleKey} onChange={(e) => setRoleKey(e.target.value)} />
        <Select label="Access" options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended (blocked immediately)' }]} value={status} onChange={(e) => setStatus(e.target.value)} />
      </div>
    </Modal>
  );
}

export default function TeamPage() {
  const { identity, can } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState(null);
  const q = useDebounce(search.trim(), 300);
  const roles = useAssignableRoles(identity);
  const allRoles = useAsync(async () => unwrap(await api.get('/roles')));

  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await api.get('/organization/members', { params: { page, limit: 15, ...(q && { search: q }), ...(role && { role }) } });
    return { rows: unwrap(res).filter((m) => m.roleKey !== 'patient'), meta: getMeta(res) };
  }, [page, q, role]);

  const columns = [
    { key: 'name', header: 'Member', cell: (m) => <span><span className="block font-medium">{fullName(m)}</span><span className="text-xs text-ink-muted">{m.email}</span></span> },
    { key: 'role', header: 'Role', cell: (m) => roleLabel(m.roleKey, allRoles.data ?? []) },
    { key: 'status', header: 'Status', cell: (m) => (m.userStatus === 'invited' ? <Badge tone="warning">Invited</Badge> : <StatusBadge status={m.status} />) },
    { key: 'mfa', header: '2FA', hideBelow: 'md', cell: (m) => (m.mfaEnabled ? <Badge tone="success">On</Badge> : <span className="text-ink-faint">Off</span>) },
    { key: 'last', header: 'Last sign-in', hideBelow: 'lg', cell: (m) => formatDateTime(m.lastLoginAt) },
    ...(can('member:update') ? [{ key: 'actions', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (m) => (m.userId === identity.user.id ? <span className="text-xs text-ink-faint">You</span> : <Button variant="ghost" size="sm" onClick={() => setEditing(m)}>Manage</Button>) }] : []),
  ];

  return (
    <>
      <PageHeader title="Team" description="Staff accounts and their roles. Changes take effect on the person's next request."
        actions={can('member:invite') && <Button icon={UserPlus} onClick={() => setInviting(true)}>Invite member</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search by name or email" className="w-full sm:w-80" />
          <Select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} wrapperClassName="w-48"
            options={[{ value: '', label: 'All roles' }, ...(allRoles.data ?? []).filter((r) => r.key !== 'patient').map((r) => ({ value: r.key, label: r.name }))]} />
        </div>
        <DataTable columns={columns} rows={data?.rows} loading={loading} error={error} onRetry={refetch} rowKey={(m) => m.membershipId}
          empty={<EmptyState icon={UserCog} title="No team members found" description={q || role ? 'Try a different search or filter.' : 'Invite your first colleague to get started.'} />} />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {inviting && <InviteModal roles={roles} onClose={() => setInviting(false)} onDone={() => { setInviting(false); refetch(); }} />}
      {editing && <EditModal member={editing} roles={roles} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refetch(); }} />}
    </>
  );
}
