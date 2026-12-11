import { useEffect, useState } from 'react';
import { AlertTriangle, FileSignature, Plus, Printer, Trash2 } from 'lucide-react';
import { Badge, Button, ErrorState, InlineAlert, Input, Modal, Select, Skeleton, StatusBadge, Textarea } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, getErrorCode, getErrorMessage, unwrap } from '../../lib/api.js';
import { formatDate, formatDateTimeTz } from '../../lib/format.js';

const VITALS = [['systolic', 'Systolic BP', 'mmHg'], ['diastolic', 'Diastolic BP', 'mmHg'], ['heartRate', 'Heart rate', 'bpm'], ['temperatureC', 'Temperature', '°C'], ['spo2', 'SpO₂', '%'], ['respiratoryRate', 'Resp. rate', '/min'], ['weightKg', 'Weight', 'kg'], ['heightCm', 'Height', 'cm']];
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)]));
const toForm = (e) => ({
  chiefComplaint: e?.chiefComplaint ?? '', notes: e?.notes ?? '', plan: e?.plan ?? '',
  vitals: Object.fromEntries(VITALS.map(([k]) => [k, e?.vitals?.[k] ?? ''])),
  diagnoses: e?.diagnoses?.length ? e.diagnoses.map((d) => ({ description: d.description, code: d.code ?? '' })) : [],
});
const toPayload = (f) => ({
  ...(f.chiefComplaint.trim() && { chiefComplaint: f.chiefComplaint.trim() }),
  vitals: clean(f.vitals), notes: f.notes.trim() || undefined, plan: f.plan.trim() || undefined,
  diagnoses: f.diagnoses.filter((d) => d.description.trim()).map((d) => ({ description: d.description.trim(), ...(d.code.trim() && { code: d.code.trim() }) })),
});

function ClinicalFields({ form, setForm, readOnly }) {
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <fieldset disabled={readOnly} className="space-y-4">
      <Input label="Chief complaint" required value={form.chiefComplaint} onChange={(e) => set('chiefComplaint', e.target.value)} />
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-soft">Vitals</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {VITALS.map(([k, label, unit]) => (
            <Input key={k} label={`${label} (${unit})`} type="number" step="any" inputMode="decimal" value={form.vitals[k]} onChange={(e) => set('vitals', { ...form.vitals, [k]: e.target.value })} />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between"><p className="text-sm font-medium text-ink-soft">Diagnoses</p>
          {!readOnly && <Button size="sm" variant="ghost" icon={Plus} onClick={() => set('diagnoses', [...form.diagnoses, { description: '', code: '' }])}>Add</Button>}</div>
        {form.diagnoses.length === 0 && <p className="text-sm text-ink-faint">None recorded.</p>}
        <div className="space-y-2">{form.diagnoses.map((d, i) => (
          <div key={i} className="flex items-center gap-2">
            <input aria-label="Diagnosis" className="input-base flex-1" placeholder="Diagnosis" value={d.description} onChange={(e) => set('diagnoses', form.diagnoses.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <input aria-label="ICD code" className="input-base w-28" placeholder="ICD code" value={d.code} onChange={(e) => set('diagnoses', form.diagnoses.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))} />
            {!readOnly && <button type="button" aria-label="Remove diagnosis" className="rounded-lg p-2 text-ink-muted hover:bg-danger-50 hover:text-danger" onClick={() => set('diagnoses', form.diagnoses.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>}
          </div>))}</div>
      </div>
      <Textarea label="Clinical notes" rows={5} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
      <Textarea label="Plan" rows={3} value={form.plan} onChange={(e) => set('plan', e.target.value)} />
    </fieldset>
  );
}

/** Draft -> signed -> amended (never edited in place). */
export function EncounterModal({ patientId, appointmentId, encounterId, onClose, onChanged }) {
  const { identity, can } = useAuth();
  const toast = useToast();
  const tz = identity.activeOrganization.timezone;
  const [id, setId] = useState(encounterId ?? null);
  const loaded = useAsync(async () => (id ? unwrap(await api.get(`/encounters/${id}`)) : null), [id]);
  const enc = loaded.data;
  const [form, setForm] = useState(toForm(null));
  const [amending, setAmending] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { if (enc) setForm(toForm(enc)); }, [enc]);
  const mine = enc ? String(enc.doctorUserId) === identity.user.id : true;
  const signed = enc?.status === 'signed';
  const editable = !signed && mine && can('clinical:write');

  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (err) { setError(err.response ? getErrorMessage(err) : err.message); } finally { setBusy(false); } };
  const save = () => run(async () => {
    if (id) await api.patch(`/encounters/${id}`, toPayload(form));
    else { const created = unwrap(await api.post('/encounters', { patientId, ...(appointmentId && { appointmentId }), ...toPayload(form) })); setId(created._id); }
    toast.success('Draft saved'); onChanged();
  });
  const sign = () => run(async () => { if (id) await api.patch(`/encounters/${id}`, toPayload(form)); const target = id ?? unwrap(await api.post('/encounters', { patientId, ...(appointmentId && { appointmentId }), ...toPayload(form) }))._id; await api.post(`/encounters/${target}/sign`, {}); toast.success('Record signed'); onChanged(); onClose(); });
  const amend = () => run(async () => {
    const base = toPayload(toForm(enc)); // the saved record, normalised the same way as the form
    const next = toPayload(form);
    const changes = {};
    for (const k of ['chiefComplaint', 'notes', 'plan', 'diagnoses', 'vitals']) {
      if (JSON.stringify(base[k] ?? null) !== JSON.stringify(next[k] ?? null)) changes[k] = next[k] ?? (k === 'diagnoses' ? [] : k === 'vitals' ? {} : '');
    }
    if (!Object.keys(changes).length) throw new Error('Change at least one field before saving the amendment');
    await api.post(`/encounters/${id}/amend`, { reason: reason.trim(), changes });
    toast.success('Amendment recorded'); setAmending(false); setReason(''); loaded.refetch(); onChanged();
  });

  return (
    <Modal open onClose={onClose} size="lg" title={signed ? 'Visit record' : id ? 'Edit visit note' : 'New visit note'}
      description={enc ? `${formatDateTimeTz(enc.visitDate, tz)} · Dr. ${enc.doctorName ?? ''}` : 'Saved as a private draft until you sign it.'}
      footer={signed ? (
        <>{mine && can('clinical:sign') && !amending && <Button variant="secondary" onClick={() => setAmending(true)}>Amend record</Button>}
          {amending && <><Button variant="secondary" onClick={() => { setAmending(false); setForm(toForm(enc)); }}>Cancel amendment</Button><Button onClick={amend} loading={busy} disabled={reason.trim().length < 5}>Save amendment</Button></>}
          {!amending && <Button onClick={onClose}>Close</Button>}</>
      ) : editable ? (
        <><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="secondary" onClick={save} loading={busy}>Save draft</Button>
          {can('clinical:sign') && <Button icon={FileSignature} onClick={sign} loading={busy} disabled={!form.chiefComplaint.trim()}>Sign record</Button>}</>
      ) : <Button onClick={onClose}>Close</Button>}>
      {loaded.error ? <ErrorState message={loaded.error} onRetry={loaded.refetch} /> : loaded.loading && id ? <Skeleton className="h-80" /> : (
        <div className="space-y-4">
          {error && <InlineAlert>{error}</InlineAlert>}
          {enc && <div className="flex items-center gap-2"><StatusBadge status={enc.status} />{enc.version > 1 && <Badge tone="warning">Amended · v{enc.version}</Badge>}</div>}
          {signed && !amending && <InlineAlert tone="info">This record is signed and cannot be edited. Use "Amend record" to correct it; the original values stay in the history.</InlineAlert>}
          {amending && <Textarea label="Reason for amendment" required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} hint="At least 5 characters. Recorded permanently." />}
          <ClinicalFields form={form} setForm={setForm} readOnly={signed ? !amending : !editable} />
          {enc?.amendments?.length > 0 && (
            <div className="rounded-lg border border-line">
              <p className="border-b border-line bg-page px-3 py-2 text-sm font-medium">Amendment history</p>
              <ul className="divide-y divide-line text-sm">{[...enc.amendments].reverse().map((a) => (
                <li key={a.version} className="px-3 py-2"><p className="font-medium">v{a.version} · {formatDateTimeTz(a.at, tz)} · {a.byName}</p><p className="text-ink-soft">Reason: {a.reason}</p>
                  <ul className="mt-1 text-xs text-ink-muted">{Object.entries(a.changes ?? {}).map(([f, c]) => <li key={f}><span className="font-medium">{f}</span>: {JSON.stringify(c.from)} → {JSON.stringify(c.to)}</li>)}</ul></li>))}</ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Printable prescription. */
export function PrescriptionSheet({ rx, orgName, tz }) {
  return (
    <div className="print-area rounded-lg border border-line bg-surface p-6 text-sm">
      <div className="flex items-start justify-between border-b border-line pb-3">
        <div><p className="text-lg font-semibold">{orgName}</p><p className="text-ink-muted">Prescription</p></div>
        <div className="text-right"><p className="font-mono font-medium">{rx.rxNumber ?? 'DRAFT'}</p><p className="text-ink-muted">{rx.issuedAt ? formatDateTimeTz(rx.issuedAt, tz) : 'Not issued'}</p></div>
      </div>
      {rx.patient && <p className="mt-3"><span className="text-ink-muted">Patient:</span> <strong>{rx.patient.firstName} {rx.patient.lastName}</strong> · MRN {rx.patient.mrn}{rx.patient.dateOfBirth ? ` · DOB ${formatDate(rx.patient.dateOfBirth)}` : ''}</p>}
      <table className="mt-4 w-full text-left"><thead className="text-xs text-ink-muted"><tr><th className="py-1">Medicine</th><th>Dose</th><th>Frequency</th><th>Days</th></tr></thead>
        <tbody className="divide-y divide-line">{rx.items.map((it, i) => <tr key={i}><td className="py-2 font-medium">{it.medicine}{it.instructions && <span className="block text-xs font-normal text-ink-muted">{it.instructions}</span>}</td><td>{it.dosage}</td><td>{it.frequency}</td><td>{it.durationDays}</td></tr>)}</tbody></table>
      {rx.notes && <p className="mt-3 text-ink-soft">Notes: {rx.notes}</p>}
      {rx.status === 'cancelled' && <p className="mt-3 font-medium text-danger">CANCELLED: {rx.cancelReason}</p>}
      <p className="mt-8 border-t border-line pt-2 text-xs text-ink-muted">Prescribed by {rx.doctorName}. Electronically issued via AXIOM HealthAI.</p>
    </div>
  );
}

const blankItem = { medicine: '', dosage: '', frequency: '', durationDays: '', instructions: '' };

export function PrescriptionModal({ patientId, encounterId, rxId, onClose, onChanged }) {
  const { identity, can } = useAuth();
  const toast = useToast();
  const tz = identity.activeOrganization.timezone;
  const [id, setId] = useState(rxId ?? null);
  const loaded = useAsync(async () => (id ? unwrap(await api.get(`/prescriptions/${id}`)) : null), [id]);
  const rx = loaded.data;
  const [items, setItems] = useState([{ ...blankItem }]);
  const [notes, setNotes] = useState('');
  const [conflicts, setConflicts] = useState(null);
  const [override, setOverride] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { if (rx) { setItems(rx.items.map((i) => ({ ...blankItem, ...i }))); setNotes(rx.notes ?? ''); } }, [rx]);
  const mine = rx ? String(rx.doctorUserId) === identity.user.id : true;
  const draft = !rx || rx.status === 'draft';
  const editable = draft && mine && can('clinical:sign');
  const setItem = (i, k, v) => setItems((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const payload = () => ({ items: items.map((x) => ({ medicine: x.medicine.trim(), dosage: x.dosage.trim(), frequency: x.frequency.trim(), durationDays: Number(x.durationDays), ...(x.instructions?.trim() && { instructions: x.instructions.trim() }) })), ...(notes.trim() && { notes: notes.trim() }) });
  const complete = items.every((x) => x.medicine.trim() && x.dosage.trim() && x.frequency.trim() && Number(x.durationDays) >= 1);

  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (err) { if (getErrorCode(err) === 'ALLERGY_CONFLICT') setConflicts(err.response.data.error.details.conflicts); else setError(getErrorMessage(err)); } finally { setBusy(false); } };
  const ensureSaved = async () => {
    if (id) { await api.patch(`/prescriptions/${id}`, payload()); return id; }
    const created = unwrap(await api.post('/prescriptions', { patientId, ...(encounterId && { encounterId }), ...payload() })); setId(created._id); return created._id;
  };
  const save = () => run(async () => { await ensureSaved(); toast.success('Draft saved'); onChanged(); });
  const issue = () => run(async () => {
    const target = await ensureSaved();
    await api.post(`/prescriptions/${target}/issue`, override ? { acknowledgeAllergy: true } : {});
    toast.success('Prescription issued'); onChanged(); setConflicts(null); loaded.refetch();
  });
  const cancel = () => run(async () => { await api.post(`/prescriptions/${id}/cancel`, { reason: cancelReason.trim() }); toast.success('Prescription cancelled'); setCancelling(false); onChanged(); loaded.refetch(); });

  return (
    <Modal open onClose={onClose} size="lg" title={rx?.rxNumber ? `Prescription ${rx.rxNumber}` : 'Prescription'} description={editable ? 'Review carefully. An issued prescription cannot be edited.' : undefined}
      footer={editable ? (<><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="secondary" onClick={save} loading={busy} disabled={!complete}>Save draft</Button><Button onClick={issue} loading={busy} disabled={!complete || (conflicts && !override)}>{conflicts ? 'Issue with override' : 'Issue prescription'}</Button></>)
        : (<>{rx?.status === 'issued' && mine && can('clinical:sign') && !cancelling && <Button variant="ghost" onClick={() => setCancelling(true)}>Cancel prescription</Button>}
          {cancelling && <Button variant="danger" loading={busy} disabled={cancelReason.trim().length < 5} onClick={cancel}>Confirm cancellation</Button>}
          {rx && <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>}<Button onClick={onClose}>Close</Button></>)}>
      {loaded.error ? <ErrorState message={loaded.error} onRetry={loaded.refetch} /> : loaded.loading && id ? <Skeleton className="h-64" /> : (
        <div className="space-y-4">
          {error && <InlineAlert>{error}</InlineAlert>}
          {conflicts && (
            <div role="alert" className="rounded-lg border border-danger/40 bg-danger-50 p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold text-danger"><AlertTriangle className="h-4 w-4" aria-hidden />Allergy conflict</p>
              <ul className="mt-1 list-disc pl-5 text-ink-soft">{conflicts.map((c, i) => <li key={i}><strong>{c.medicine}</strong> may conflict with recorded allergy to <strong>{c.substance}</strong> ({c.severity}{c.reaction ? `, ${c.reaction}` : ''})</li>)}</ul>
              <label className="mt-2 flex items-start gap-2"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-line text-danger focus:ring-danger/40" /><span>I have reviewed this and want to issue anyway. The override is recorded.</span></label>
            </div>
          )}
          {!draft && rx ? <PrescriptionSheet rx={rx} orgName={identity.activeOrganization.name} tz={tz} /> : (
            <fieldset disabled={!editable} className="space-y-3">
              {items.map((it, i) => (
                <div key={i} className="rounded-lg border border-line p-3">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Input label="Medicine" required wrapperClassName="sm:col-span-2" value={it.medicine} onChange={(e) => setItem(i, 'medicine', e.target.value)} />
                    <Input label="Dose" required placeholder="500 mg" value={it.dosage} onChange={(e) => setItem(i, 'dosage', e.target.value)} />
                    <Input label="Days" required type="number" min="1" max="365" value={it.durationDays} onChange={(e) => setItem(i, 'durationDays', e.target.value)} />
                    <Select label="Frequency" required placeholder="Choose" options={['Once daily', 'Twice daily', 'Three times daily', 'Four times daily', 'At night', 'Every 8 hours', 'As needed'].map((v) => ({ value: v, label: v }))} value={it.frequency} onChange={(e) => setItem(i, 'frequency', e.target.value)} />
                    <Input label="Instructions" wrapperClassName="sm:col-span-3" placeholder="After food" value={it.instructions} onChange={(e) => setItem(i, 'instructions', e.target.value)} />
                  </div>
                  {items.length > 1 && editable && <Button size="sm" variant="ghost" icon={Trash2} className="mt-2" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>Remove</Button>}
                </div>
              ))}
              {editable && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setItems((l) => [...l, { ...blankItem }])}>Add medicine</Button>}
              <Textarea label="Notes to patient / pharmacist" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </fieldset>
          )}
          {cancelling && <Textarea label="Reason for cancelling" required rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} hint="At least 5 characters." />}
        </div>
      )}
    </Modal>
  );
}
