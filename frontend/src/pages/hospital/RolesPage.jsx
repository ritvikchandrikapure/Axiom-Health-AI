import { useState } from 'react';
import { KeyRound, Lock, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, ConfirmDialog, EmptyState, ErrorState, InlineAlert, Input, Modal, PageHeader, Skeleton, Textarea } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { roleSchema } from '../../lib/validators.js';

const GROUP_LABEL = { organization: 'Organization', member: 'Team', role: 'Roles', audit: 'Audit', patient: 'Patients', self: 'Own profile', clinical: 'Clinical', appointment: 'Appointments', lab: 'Laboratory', pharmacy: 'Pharmacy', billing: 'Billing', operations: 'Operations' };
const prettyPerm = (p) => p.split(':').slice(1).join(' ').replace(/_/g, ' ');

function RoleModal({ role, catalog, onClose, onDone }) {
  const toast = useToast();
  const editing = Boolean(role);
  const form = useForm({
    schema: roleSchema, initial: { name: role?.name ?? '', description: role?.description ?? '', permissions: role?.permissions ?? [] },
    onSubmit: async (v) => {
      const body = { name: v.name, description: v.description || undefined, permissions: v.permissions };
      if (editing) await api.patch(`/roles/${role.id}`, body); else await api.post('/roles', body);
      toast.success(editing ? 'Role updated' : 'Role created'); onDone();
    },
  });
  const groups = catalog.reduce((acc, p) => ((acc[p.group] ??= []).push(p), acc), {});
  const toggle = (key) => form.setValue('permissions', form.values.permissions.includes(key) ? form.values.permissions.filter((k) => k !== key) : [...form.values.permissions, key]);

  return (
    <Modal open onClose={onClose} size="lg" title={editing ? `Edit ${role.name}` : 'Create custom role'} description="You can only grant permissions you hold yourself."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={form.handleSubmit} loading={form.submitting}>{editing ? 'Save role' : 'Create role'}</Button></>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-5">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <div className="grid gap-4 sm:grid-cols-2"><Input label="Role name" required {...form.bind('name')} /><Textarea label="Description" rows={1} {...form.bind('description')} /></div>
        <fieldset>
          <legend className="text-sm font-medium text-ink-soft">Permissions</legend>
          {form.errors.permissions && <p role="alert" className="mt-1 text-xs text-danger">{form.errors.permissions}</p>}
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {Object.entries(groups).map(([group, perms]) => (
              <div key={group} className="rounded-lg border border-line p-3">
                <p className="mb-2 text-xs font-semibold text-ink-soft">{GROUP_LABEL[group] ?? group}{group === 'clinical' && <Badge tone="warning" className="ml-2">Sensitive</Badge>}</p>
                <div className="space-y-1.5">
                  {perms.map((p) => (
                    <label key={p.key} className={`flex items-center gap-2 text-sm ${p.grantable ? 'cursor-pointer' : 'cursor-not-allowed text-ink-faint'}`}>
                      <input type="checkbox" disabled={!p.grantable} checked={form.values.permissions.includes(p.key)} onChange={() => toggle(p.key)} className="h-4 w-4 rounded border-line text-brand focus:ring-brand/40" />
                      <span className="capitalize">{prettyPerm(p.key)}</span>{!p.grantable && <Lock className="h-3 w-3" aria-label="You do not hold this permission" />}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

export default function RolesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const roles = useAsync(async () => unwrap(await api.get('/roles')));
  const catalog = useAsync(async () => unwrap(await api.get('/permissions')));
  const [modal, setModal] = useState(null); // { role? }
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const manage = can('role:manage');

  const remove = async () => {
    setBusy(true);
    try { await api.delete(`/roles/${deleting.id}`); toast.success('Role deleted'); setDeleting(null); roles.refetch(); }
    catch (err) { toast.error(getErrorMessage(err)); setDeleting(null); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Roles and permissions" description="Built-in roles are fixed. Create custom roles for anything more specific."
        actions={manage && <Button icon={Plus} onClick={() => setModal({})} disabled={!catalog.data}>Create custom role</Button>} />
      {roles.error ? <Card><ErrorState message={roles.error} onRetry={roles.refetch} /></Card>
        : roles.loading ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
          : roles.data.length === 0 ? <Card><EmptyState icon={KeyRound} title="No roles" /></Card> : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {roles.data.map((r) => (
                <Card key={r.key}>
                  <CardBody className="flex h-full flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><h3 className="truncate text-base font-semibold">{r.name}</h3>{r.description && <p className="mt-0.5 text-sm text-ink-muted">{r.description}</p>}</div>
                      {r.isSystem ? <Badge>Built-in</Badge> : <Badge tone="brand">Custom</Badge>}
                    </div>
                    <p className="mt-3 text-sm text-ink-muted">{r.permissions.length} permissions</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">{[...new Set(r.permissions.map((p) => p.split(':')[0]))].map((g) => <Badge key={g} tone={g === 'clinical' ? 'warning' : 'neutral'}>{GROUP_LABEL[g] ?? g}</Badge>)}</div>
                    {!r.isSystem && manage && (
                      <div className="mt-auto flex gap-2 pt-4"><Button variant="secondary" size="sm" onClick={() => setModal({ role: r })} disabled={!catalog.data}>Edit</Button><Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleting(r)}>Delete</Button></div>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
      {modal && catalog.data && <RoleModal role={modal.role} catalog={catalog.data} onClose={() => setModal(null)} onDone={() => { setModal(null); roles.refetch(); }} />}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={remove} loading={busy} tone="danger" confirmLabel="Delete role" title={`Delete ${deleting?.name}?`} message="This cannot be undone. Roles that members still hold cannot be deleted." />
    </>
  );
}
