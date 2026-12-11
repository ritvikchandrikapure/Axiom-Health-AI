import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, Users } from 'lucide-react';
import { Button, Card, DataTable, EmptyState, InlineAlert, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatusBadge } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getMeta, unwrap } from '../../lib/api.js';
import { ageFrom, formatDate, fullName, toDateInput } from '../../lib/format.js';
import { patientSchema } from '../../lib/validators.js';

const GENDERS = [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }, { value: 'unknown', label: 'Unknown' }];
const BLOOD = ['unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((v) => ({ value: v, label: v === 'unknown' ? 'Unknown' : v }));
const blank = { firstName: '', lastName: '', dateOfBirth: '', gender: 'unknown', bloodGroup: 'unknown', phone: '', email: '' };

function PatientModal({ patient, canEdit, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(patient);
  const form = useForm({
    schema: patientSchema,
    initial: editing ? { ...blank, ...patient, dateOfBirth: toDateInput(patient.dateOfBirth), phone: patient.phone ?? '', email: patient.email ?? '' } : blank,
    onSubmit: async (values) => {
      const payload = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
      if (editing) await api.patch(`/patients/${patient._id}`, payload); else await api.post('/patients', payload);
      toast.success(editing ? 'Patient updated' : 'Patient added');
      onSaved();
    },
  });
  const ro = editing && !canEdit;
  return (
    <Modal open onClose={onClose} size="md" title={editing ? (ro ? 'Patient details' : 'Edit patient') : 'Add patient'}
      description={editing ? `MRN ${patient.mrn}` : 'A medical record number is generated automatically.'}
      footer={ro ? <Button variant="secondary" onClick={onClose}>Close</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={form.handleSubmit} loading={form.submitting}>{editing ? 'Save changes' : 'Add patient'}</Button></>}>
      <form onSubmit={form.handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {form.formError && <InlineAlert className="sm:col-span-2">{form.formError}</InlineAlert>}
        <fieldset disabled={ro} className="contents">
          <Input label="First name" required {...form.bind('firstName')} />
          <Input label="Last name" required {...form.bind('lastName')} />
          <Input label="Date of birth" type="date" required max={new Date().toISOString().slice(0, 10)} {...form.bind('dateOfBirth')} />
          <Select label="Gender" options={GENDERS} {...form.bind('gender')} />
          <Select label="Blood group" options={BLOOD} {...form.bind('bloodGroup')} />
          <Input label="Phone" type="tel" {...form.bind('phone')} />
          <Input label="Email" type="email" wrapperClassName="sm:col-span-2" {...form.bind('email')} />
        </fieldset>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

export default function PatientsPage({ description, chartBase }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // null | { patient? }
  const q = useDebounce(search.trim(), 300);

  const { data, loading, error, refetch } = useAsync(async () => {
    const res = await api.get('/patients', { params: { page, limit: 15, ...(q && { search: q }), ...(status && { status }) } });
    return { rows: unwrap(res), meta: getMeta(res) };
  }, [page, q, status]);

  const columns = [
    { key: 'mrn', header: 'MRN', cell: (p) => <span className="font-mono text-xs text-ink-soft">{p.mrn}</span> },
    { key: 'name', header: 'Patient', cell: (p) => <span className="font-medium">{fullName(p)}</span> },
    { key: 'age', header: 'Age', hideBelow: 'sm', cell: (p) => `${ageFrom(p.dateOfBirth)} · ${p.gender === 'unknown' ? '—' : p.gender}` },
    { key: 'phone', header: 'Phone', hideBelow: 'md', cell: (p) => p.phone ?? '—' },
    { key: 'registered', header: 'Registered', hideBelow: 'lg', cell: (p) => formatDate(p.createdAt) },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
  ];

  return (
    <>
      <PageHeader title="Patients" description={description ?? 'Search and manage patient records for your organization.'}
        actions={can('patient:create') && <Button icon={UserPlus} onClick={() => setModal({})}>Add patient</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search by name, MRN or phone" className="w-full sm:w-80" />
          <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} wrapperClassName="w-40"
            options={[{ value: '', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </div>
        <DataTable columns={columns} rows={data?.rows} loading={loading} error={error} onRetry={refetch} onRowClick={(p) => (chartBase && can('clinical:read') ? navigate(`${chartBase}/${p._id}`) : setModal({ patient: p }))}
          empty={<EmptyState icon={Users} title={q || status ? 'No patients match your filters' : 'No patients yet'} description={q || status ? 'Try a different search.' : 'Added patients will appear here.'}
            action={!q && !status && can('patient:create') && <Button icon={UserPlus} onClick={() => setModal({})}>Add patient</Button>} />} />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      {modal && <PatientModal patient={modal.patient} canEdit={can('patient:update')} onClose={() => setModal(null)} onSaved={() => { setModal(null); refetch(); }} />}
    </>
  );
}
