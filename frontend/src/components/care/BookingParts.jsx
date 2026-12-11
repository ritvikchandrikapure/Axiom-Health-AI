import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Plus, Trash2, Check, ArrowRight, Stethoscope, CalendarDays, ClipboardCheck } from 'lucide-react';
import { PaymentChoice } from '../consult/PaymentChoice.jsx';
import { VisitTypePicker } from '../consult/VisitTypePicker.jsx';
import { Button, ErrorState, InlineAlert, Input, Modal, SearchInput, Select, Skeleton, Textarea } from '../ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { api, getErrorMessage, unwrap, sharedGet } from '../../lib/api.js';
import { DAY_NAMES, formatDayTz, formatTime, fullName, todayIn } from '../../lib/format.js';
import { validateAvailability } from '../../lib/schedule.js';
import { cn } from '../../lib/cn.js';
import { ALL_MODES, formatMoney, MODE_TITLE } from '../../lib/consult.js';

const addDays = (dateStr, n) => { const [y, m, d] = dateStr.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dateInputInTz = (value, tz) => new Intl.DateTimeFormat('en-CA', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(value));

/** Pick a date, see the doctor's real free/busy slots (computed by the server in the clinic's time zone) and choose one. */
export function SlotPicker({ doctorId, date, onDate, selected, onSelect, tz, weeklyAvailability }) {
  const today = todayIn(tz);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const workingHours = weeklyAvailability?.filter((window) => window.day === day) ?? [];
  const { data, loading, error, refetch } = useAsync(async () => (doctorId && date ? unwrap(await api.get(`/doctors/${doctorId}/slots`, { params: { date } })) : null), [doctorId, date]);
  // Jump to the first day that still has a free slot, so people never land on an empty "today".
  const searched = useRef('');
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    if (!doctorId || searched.current === doctorId) return undefined;
    searched.current = doctorId;
    let cancelled = false;
    (async () => {
      setSearching(true);
      try {
        for (let i = 0; i <= 14; i += 1) {
          const day = addDays(today, i);
          const res = unwrap(await api.get(`/doctors/${doctorId}/slots`, { params: { date: day } }));
          if (res?.slots?.some((slot) => slot.available)) { if (!cancelled) { onDate(day); onSelect(null); } break; }
        }
      } catch { /* keep the chosen date */ } finally { if (!cancelled) setSearching(false); }
    })();
    return () => { cancelled = true; searched.current = ''; };
  }, [doctorId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <Input label="Date" type="date" min={today} max={addDays(today, 90)} value={date} onChange={(e) => { onDate(e.target.value); onSelect(null); }} hint={`Times are shown in the clinic's time zone (${tz.replace('_', ' ')}).`} />
      {doctorId && date && weeklyAvailability && <p className="text-sm text-ink-muted">
        Doctor's hours for {DAY_NAMES[day]}: {workingHours.length ? workingHours.map((window) => `${window.start} to ${window.end}`).join(', ') : 'Not scheduled'} ({tz.replace('_', ' ')}).
      </p>}
      {searching ? <p className="text-sm text-ink-muted">Finding the next available time…</p> : !doctorId || !date ? <p className="text-sm text-ink-muted">Choose a doctor and date to see available times.</p>
        : loading ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
          : error ? <ErrorState title="Could not load times" message={error} onRetry={refetch} />
            : !data?.slots.length ? <InlineAlert tone="info">The doctor does not work on {formatDayTz(`${date}T12:00:00Z`, 'UTC')}. Try another date.</InlineAlert>
              : data.slots.every((s) => !s.available) ? <InlineAlert tone="warning">No free times on this date. Try another date.</InlineAlert>
                : (
                  <div role="radiogroup" aria-label="Available times" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {data.slots.map((s) => (
                      <button key={s.start} type="button" role="radio" aria-checked={selected?.start === s.start} disabled={!s.available} onClick={() => onSelect(s)}
                        className={cn('rounded-lg border px-2 py-2 text-sm font-medium tabular-nums transition-colors',
                          !s.available && 'cursor-not-allowed border-line bg-page text-ink-faint line-through',
                          s.available && selected?.start !== s.start && 'border-line hover:border-brand hover:bg-brand-50',
                          selected?.start === s.start && 'border-brand-fill bg-brand-fill text-brand-contrast')}>
                        {formatTime(s.start, tz)}
                      </button>
                    ))}
                  </div>
                )}
      {data?.consultationFee > 0 && <p className="text-sm text-ink-muted">Consultation fee: <span className="font-medium text-ink">₹{data.consultationFee}</span></p>}
    </div>
  );
}

function PatientPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const term = useDebounce(q.trim(), 300);
  const { data, loading } = useAsync(async () => (term.length >= 2 ? unwrap(await api.get('/patients', { params: { search: term, limit: 6, status: 'active' } })) : []), [term]);
  if (value) return <div className="flex items-center justify-between rounded-lg border border-line bg-page px-3 py-2 text-sm"><span><span className="font-medium">{fullName(value)}</span> <span className="text-ink-muted">· {value.mrn}</span></span><button type="button" className="text-brand hover:underline" onClick={() => onChange(null)}>Change</button></div>;
  return (
    <div className="space-y-2">
      <SearchInput value={q} onChange={setQ} placeholder="Search patient by name, MRN or phone" />
      {term.length >= 2 && (loading ? <Skeleton className="h-10" /> : data?.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line">{data.map((p) => <li key={p._id}><button type="button" onClick={() => onChange(p)} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-brand-50"><span className="font-medium">{fullName(p)}</span><span className="text-ink-muted">{p.mrn}</span></button></li>)}</ul>
      ) : <p className="text-sm text-ink-muted">No matching patients.</p>)}
    </div>
  );
}

/** mode="patient": books for the signed-in patient. mode="staff": staff search for a patient first. */
export function BookingModal({ mode, onClose, onBooked, presetPatient, initialVisitType }) {
  const { identity } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [patient, setPatient] = useState(presetPatient ?? null);
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayIn(identity.activeOrganization?.timezone ?? 'Asia/Kolkata'));
  const [slot, setSlot] = useState(null);
  const [reason, setReason] = useState('');
  const [visitType, setVisitType] = useState(initialVisitType || 'in_person');
  const [paymentMode, setPaymentMode] = useState('offline');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const facilityReady = mode !== 'patient' || Boolean(identity.activeOrganization);
  const tz = identity.activeOrganization?.timezone ?? 'Asia/Kolkata';
  const doctors = useAsync(async () => facilityReady ? unwrap(await sharedGet('/doctors')) : [], [facilityReady, identity.activeOrganization?.id]);
  const bookable = (doctors.data ?? []).filter(d => d.bookingStatus === 'bookable' && (!initialVisitType || d.consultationModes?.includes(initialVisitType)));
  const selectedDoctor = bookable.find((d) => d.userId === doctorId);
  const offered = selectedDoctor?.consultationModes ?? ALL_MODES;
  // Staff book in-person visits only (online consultations are booked and paid by the patient); patients choose among what the doctor offers.
  const allowedTypes = mode === 'staff' ? offered.filter(m => m === 'in_person') : initialVisitType ? offered.filter(m => m === initialVisitType) : offered;
  const type = allowedTypes.includes(visitType) ? visitType : allowedTypes[0];
  const online = type === 'chat' || type === 'video';
  const fee = selectedDoctor?.consultationFee ?? 0;

  useEffect(() => {
    setStep(0);
    setDate(todayIn(tz));
    setDoctorId('');
    setSlot(null);
  }, [identity.activeOrganization?.id]);

  const submit = async () => {
    if (!ready || busy || step !== 2) return;
    setBusy(true); setError(null);
    try {
      const body = { doctorUserId: doctorId, start: slot.start, ...(reason.trim() && { reason: reason.trim() }) };
      let booked;
      if (mode === 'staff') await api.post('/appointments', { ...body, patientId: patient._id });
      else booked = unwrap(await api.post('/me/appointments', { ...body, mode: type, ...(!online && fee > 0 && { paymentMode }) }));
      toast.success(booked?.paymentStatus === 'pending' ? 'Slot reserved. Complete the payment to confirm.' : 'Appointment booked'); onBooked(booked);
    } catch (err) { setError(getErrorMessage(err)); setSlot(null); setStep(1); } finally { setBusy(false); }
  };

  const ready = facilityReady && selectedDoctor && doctorId && slot && type && !doctors.loading && !doctors.error && (mode === 'patient' || patient);
  const providerReady = facilityReady && !!selectedDoctor && !!type && (mode === 'patient' || !!patient) && !doctors.loading && !doctors.error;
  const steps = [{label:'Care',icon:Stethoscope},{label:'Date & time',icon:CalendarDays},{label:'Review',icon:ClipboardCheck}];
  const needsPayment = fee > 0 && (online || (mode === 'patient' && paymentMode === 'online'));
  return (
    <Modal open onClose={busy ? undefined : onClose} dismissible={!busy} size="lg" title="Book an appointment" description={mode === 'staff' ? 'Book on behalf of a patient.' : `At ${identity.activeOrganization?.name ?? 'the selected provider'}`}
      footer={<><Button variant="secondary" disabled={busy} onClick={()=>step===0?onClose():(setSlot(null),setStep(s=>s-1))}>{step===0?'Cancel':'Back'}</Button>{step<2?<Button icon={ArrowRight} disabled={step===0?!providerReady:!ready} onClick={()=>{setError(null);setStep(s=>s+1);}}>Continue</Button>:<Button onClick={submit} disabled={!ready} loading={busy} icon={CalendarClock}>{needsPayment ? `Continue to payment · ${formatMoney(fee)}` : 'Confirm booking'}</Button>}</>}>
      <div className="space-y-5">
        <p className="sr-only" role="status">Step {step+1} of 3: {steps[step].label}</p><ol className="booking-steps" aria-label="Booking progress">{steps.map(({label,icon:Icon},i)=><li key={label} aria-current={step===i?'step':undefined} className={`booking-step ${step===i?'is-current':step>i?'is-done':''}`}><span className="booking-step-icon">{step>i?<Check size={18}/>:<Icon size={18}/>}</span><span className="min-w-0 text-xs font-semibold sm:text-sm">{label}</span></li>)}</ol>
        {error && <InlineAlert>{error}</InlineAlert>}
        <fieldset disabled={busy} className="min-w-0 space-y-4">
        {step===0&&<section className="space-y-4 health-step-enter" aria-label="Choose care"><h3 className="text-xl">Choose your care</h3>
        {mode === 'staff' && <div><p className="mb-1.5 text-sm font-medium text-ink-soft">Patient</p><PatientPicker value={patient} onChange={setPatient} /></div>}
        {!facilityReady&&<InlineAlert tone="info">Choose a registered hospital or clinic before booking.</InlineAlert>}
        {facilityReady && <>
          {doctors.error ? <ErrorState message={doctors.error} onRetry={doctors.refetch} /> : doctors.loading ? <Skeleton className="h-20"/> : !bookable.length ? <InlineAlert tone="info">No doctors offer this visit option right now.</InlineAlert> : <div role="group" aria-label="Choose doctor" className="grid gap-2 sm:grid-cols-2">{bookable.map(d=><button type="button" key={d.userId} aria-pressed={doctorId===d.userId} onClick={()=>{setDoctorId(d.userId);setSlot(null);}} className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left ${doctorId===d.userId?'border-brand bg-brand-50':'border-line hover:bg-surface-2'}`}><span className="health-action-icon"><Stethoscope size={20}/></span><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{d.name}</span><span className="block text-xs text-ink-muted">{d.specialty||'Doctor'} · {formatMoney(d.consultationFee??0)}</span></span>{doctorId===d.userId&&<Check size={18} className="shrink-0 text-brand"/>}</button>)}</div>}
          {selectedDoctor && (allowedTypes.length ? <VisitTypePicker value={type} offered={offered} onlineNeedsFee={selectedDoctor?.onlineNeedsFee} allowed={mode === 'staff' ? ['in_person'] : initialVisitType ? [initialVisitType] : ALL_MODES} disabledNote={mode === "staff" ? "Patients book online consultations themselves" : "Choose a different visit option in the directory"} onChange={(m) => { setVisitType(m); setSlot(null); }} /> : <InlineAlert tone="warning">This doctor does not offer an eligible consultation type.</InlineAlert>)}
        </>}</section>}
        {step===1&&<section className="space-y-4 health-step-enter" aria-label="Choose date and time"><h3 className="text-xl">Choose a date &amp; time</h3><div className="rounded-2xl bg-surface-2 p-3 text-sm font-medium">{selectedDoctor?.name} · {MODE_TITLE[type]}</div><SlotPicker doctorId={doctorId} date={date} onDate={setDate} selected={slot} onSelect={setSlot} tz={tz} weeklyAvailability={selectedDoctor?.weeklyAvailability} />{slot&&<p className="rounded-lg bg-brand-50 p-3 text-sm text-brand">Selected: <strong>{formatDayTz(slot.start,tz)}, {formatTime(slot.start,tz)}</strong></p>}</section>}
        {step===2&&<section className="space-y-4 health-step-enter" aria-label="Review booking"><h3 className="text-xl">Review your appointment</h3><dl className="grid gap-3 rounded-2xl border border-line bg-surface-2 p-4 sm:grid-cols-2">{[['Provider',identity.activeOrganization?.name],['Doctor',selectedDoctor?.name],['Visit type',MODE_TITLE[type]],['Date & time',slot?`${formatDayTz(slot.start,tz)}, ${formatTime(slot.start,tz)}`:'Select a time'],['Consultation fee',formatMoney(fee)],...(mode==='staff'?[['Patient',fullName(patient)]]:[])].map(([label,value])=><div key={label}><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{value||'—'}</dd></div>)}</dl>
          {selectedDoctor && online && <div className="rounded-lg border border-line bg-page p-3 text-sm">
            <div className="flex justify-between"><span className="text-ink-muted">Consultation fee</span><span className="font-semibold">{formatMoney(fee)}</span></div>
            <p className="mt-1 text-xs text-ink-muted">Pay online to confirm. Your slot is held while you pay, and you are refunded if the doctor declines.</p>
          </div>}
          {selectedDoctor && !online && type && fee > 0 && (mode === 'patient'
            ? <div className="space-y-2"><PaymentChoice value={paymentMode} onChange={setPaymentMode} fee={fee} /></div>
            : <div className="rounded-lg border border-line bg-page p-3 text-sm">Consultation fee <span className="font-semibold">{formatMoney(fee)}</span> is collected at the clinic.</div>)}
          <Textarea label="Reason for visit (optional)" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </section>}
        </fieldset>
      </div>
    </Modal>
  );
}

export function RescheduleModal({ appointment, onClose, onDone, patientMode = false }) {
  const { identity } = useAuth();
  const toast = useToast();
  const tz = identity.activeOrganization.timezone;
  const [date, setDate] = useState(patientMode ? dateInputInTz(appointment.start, tz) : todayIn(tz));
  const [slot, setSlot] = useState(null);
  const [reason, setReason] = useState(appointment.reason ?? '');
  const [type, setType] = useState(appointment.mode ?? 'in_person');
  const [payMode, setPayMode] = useState(appointment.paymentMode ?? 'offline');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const reasonChanged = reason.trim() !== (appointment.reason ?? '');
  const typeChanged = patientMode && type !== (appointment.mode ?? 'in_person');
  const doctorInfo = useAsync(async () => (patientMode ? (unwrap(await sharedGet('/doctors')).find((d) => d.userId === appointment.doctorUserId) ?? null) : null), [appointment.doctorUserId, patientMode]);
  const offered = doctorInfo.data?.consultationModes ?? ALL_MODES;
  const fee = doctorInfo.data?.consultationFee ?? 0;
  const wasOnline = appointment.mode === 'chat' || appointment.mode === 'video';
  const toOnline = type === 'chat' || type === 'video';
  const isPaid = appointment.paymentStatus === 'paid';
  const payChanged = patientMode && !toOnline && !isPaid && fee > 0 && payMode !== (appointment.paymentMode ?? 'offline');
  const willPay = !isPaid && fee > 0 && ((typeChanged && toOnline) || (payChanged && payMode === 'online'));
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      if (patientMode) {
        const res = unwrap(await api.post(`/me/appointments/${appointment.id}/reschedule`, {
          ...(slot && { start: slot.start }),
          ...(reasonChanged && { reason: reason.trim() }),
          ...(typeChanged && { mode: type }),
          ...(payChanged && { paymentMode: payMode }),
        }));
        toast.success(res.paymentStatus === 'pending' ? 'Updated. Complete the payment to confirm.' : 'Appointment updated');
        onDone(res); return;
      } else {
        await api.post(`/appointments/${appointment.id}/reschedule`, { start: slot.start });
        toast.success('Appointment rescheduled');
      }
      onDone();
    }
    catch (err) { setError(getErrorMessage(err)); setSlot(null); } finally { setBusy(false); }
  };
  const canSave = patientMode ? Boolean(slot || reasonChanged || typeChanged || payChanged) : Boolean(slot);
  const description = patientMode
    ? `With ${appointment.doctorName} · ${formatDayTz(appointment.start, tz)} at ${formatTime(appointment.start, tz)}`
    : `${appointment.patientName} with ${appointment.doctorName}`;
  return (
    <Modal open onClose={onClose} title={patientMode ? 'Edit appointment' : 'Reschedule appointment'} description={description}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} disabled={!canSave} loading={busy}>{patientMode ? (willPay ? `Save and pay ${formatMoney(fee)}` : 'Save changes') : 'Move appointment'}</Button></>}>
      <div className="space-y-3">
        {error && <InlineAlert>{error}</InlineAlert>}
        {patientMode && <VisitTypePicker value={type} offered={offered} onChange={setType} />}
        {patientMode && !toOnline && !isPaid && fee > 0 && <PaymentChoice value={payMode} onChange={setPayMode} fee={fee} />}
        {typeChanged && (
          <InlineAlert tone="info">
            {isPaid ? `You have already paid ${formatMoney(appointment.amount)}. That payment stays, nothing more to pay.${toOnline && !wasOnline ? ' The doctor needs to accept the online consultation.' : ''}`
              : toOnline ? `This becomes an online consultation. You pay ${formatMoney(fee)} (the doctor's fee) online after saving, and the doctor then confirms it.`
                : fee > 0 ? `This becomes an in-person visit. Fee ${formatMoney(fee)}: ${payMode === 'online' ? 'you pay online after saving.' : 'pay at the clinic.'}` : 'This becomes an in-person visit.'}
          </InlineAlert>
        )}
        <SlotPicker doctorId={appointment.doctorUserId} date={date} onDate={setDate} selected={slot} onSelect={setSlot} tz={tz} />
        {patientMode && <Textarea label="Reason for visit (optional)" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </div>
    </Modal>
  );
}

/** Working hours + consultation details for one doctor. Same rules the server enforces. */
export function ScheduleEditor({ doctor, onClose, onSaved }) {
  const toast = useToast();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get(`/doctors/${doctor.userId}/profile`)));
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    if (data) setForm({
      specialty: data.specialty ?? '', qualifications: data.qualifications ?? '', registrationNumber: data.registrationNumber ?? '', bio: data.bio ?? '',
      consultationFee: data.consultationFee ?? 0, slotMinutes: data.slotMinutes ?? 15, acceptingAppointments: data.acceptingAppointments ?? true,
      consultationModes: data.consultationModes ?? ALL_MODES,
      weeklyAvailability: data.weeklyAvailability ?? [],
    });
  }, [data]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const windows = form?.weeklyAvailability ?? [];
  const problems = form ? validateAvailability(windows, Number(form.slotMinutes)) : [];
  const update = (idx, patch) => set('weeklyAvailability', windows.map((w, i) => (i === idx ? { ...w, ...patch } : w)));

  const save = async () => {
    setSaving(true); setFormError(null);
    try {
      await api.put(`/doctors/${doctor.userId}/profile`, {
        specialty: form.specialty.trim() || undefined, qualifications: form.qualifications.trim() || undefined, registrationNumber: form.registrationNumber.trim() || undefined, bio: form.bio.trim() || undefined,
        consultationFee: Number(form.consultationFee) || 0, slotMinutes: Number(form.slotMinutes), acceptingAppointments: form.acceptingAppointments, consultationModes: Number(form.consultationFee) > 0 ? form.consultationModes : form.consultationModes.filter((m) => m === 'in_person'), weeklyAvailability: windows,
      });
      toast.success('Schedule saved'); onSaved();
    } catch (err) { setFormError(getErrorMessage(err)); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} size="lg" title={`Schedule: ${doctor.name}`} description="Patients can only book inside these hours."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving} disabled={!form || problems.length > 0 || !(Number(form.consultationFee) > 0 ? form.consultationModes : form.consultationModes.filter((m) => m === 'in_person')).length}>Save schedule</Button></>}>
      {error ? <ErrorState message={error} onRetry={refetch} /> : loading || !form ? <Skeleton className="h-64" /> : (
        <div className="space-y-5">
          {formError && <InlineAlert>{formError}</InlineAlert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Specialty" value={form.specialty} onChange={(e) => set('specialty', e.target.value)} />
            <Input label="Qualifications" value={form.qualifications} onChange={(e) => set('qualifications', e.target.value)} />
            <Input label="Registration number" value={form.registrationNumber} onChange={(e) => set('registrationNumber', e.target.value)} />
            <Input label="Consultation fee (₹)" type="number" min="0" value={form.consultationFee} onChange={(e) => set('consultationFee', e.target.value)} />
            <Select label="Appointment length" options={[10, 15, 20, 30, 45, 60].map((m) => ({ value: m, label: `${m} minutes` }))} value={form.slotMinutes} onChange={(e) => set('slotMinutes', e.target.value)} />
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={form.acceptingAppointments} onChange={(e) => set('acceptingAppointments', e.target.checked)} className="h-4 w-4 rounded border-line text-brand focus:ring-brand/40" />Accepting new appointments</label>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink-soft">Visit types patients can book</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              {[['in_person', 'In-person'], ['chat', 'Chat consultation'], ['video', 'Video consultation']].map(([m, label]) => (
                <label key={m} className={cn('flex items-center gap-2', m !== 'in_person' && !(Number(form.consultationFee) > 0) && 'opacity-50')}><input type="checkbox" disabled={m !== 'in_person' && !(Number(form.consultationFee) > 0)} checked={form.consultationModes.includes(m) && (m === 'in_person' || Number(form.consultationFee) > 0)} className="h-4 w-4 rounded border-line text-brand focus:ring-brand/40"
                  onChange={(e) => set('consultationModes', e.target.checked ? [...form.consultationModes, m] : form.consultationModes.filter((x) => x !== m))} />{label}</label>
              ))}
            </div>
            {form.consultationModes.length === 0 && <p role="alert" className="mt-1 text-xs text-danger">Offer at least one visit type.</p>}
            <p className="mt-1 text-xs text-ink-muted">{Number(form.consultationFee) > 0 ? 'Chat and video consultations are always paid online by the patient (your consultation fee) before they can connect, then appear under Consultation requests.' : 'Set a consultation fee above ₹0 to turn on chat and video. Online consultations are never free.'}</p>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink-soft">Weekly working hours</legend>
            <div className="divide-y divide-line rounded-lg border border-line">
              {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                const rows = windows.map((w, idx) => ({ ...w, idx })).filter((w) => w.day === day);
                return (
                  <div key={day} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
                    <p className="w-24 pt-2 text-sm font-medium">{DAY_NAMES[day]}</p>
                    <div className="min-w-0 flex-1 space-y-2">
                      {rows.length === 0 && <p className="pt-2 text-sm text-ink-faint">Not working</p>}
                      {rows.map((w) => (
                        <div key={w.idx} className="flex items-center gap-2">
                          <input aria-label={`${DAY_NAMES[day]} start`} type="time" className="input-base w-32" value={w.start} onChange={(e) => update(w.idx, { start: e.target.value })} />
                          <span className="text-ink-muted">to</span>
                          <input aria-label={`${DAY_NAMES[day]} end`} type="time" className="input-base w-32" value={w.end} onChange={(e) => update(w.idx, { end: e.target.value })} />
                          <button type="button" aria-label="Remove hours" onClick={() => set('weeklyAvailability', windows.filter((_, i) => i !== w.idx))} className="rounded-lg p-2 text-ink-muted hover:bg-danger-50 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      ))}
                    </div>
                    <Button variant="ghost" size="sm" icon={Plus} onClick={() => set('weeklyAvailability', [...windows, { day, start: rows.length ? rows[rows.length - 1].end : '09:00', end: rows.length ? '18:00' : '13:00' }])}>Add hours</Button>
                  </div>
                );
              })}
            </div>
            {problems.length > 0 && <ul role="alert" className="mt-2 list-disc pl-5 text-xs text-danger">{[...new Set(problems)].map((p) => <li key={p}>{p}</li>)}</ul>}
          </fieldset>
        </div>
      )}
    </Modal>
  );
}
