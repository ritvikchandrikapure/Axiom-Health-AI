import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, zonedDateString } from '../../../backend/src/utils/slots.js';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';

let ctx; let A; let B; const T = {}; const U = {}; let patA; let patA2; let patB; let tomorrow;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' }));

before(async () => {
  ctx = await startTestApp();
  const { models } = ctx;
  A = await makeOrg(models, 'Care Hospital A');
  B = await makeOrg(models, 'Care Hospital B');
  for (const [key, role] of [['admin', 'org_admin'], ['doc', 'doctor'], ['doc2', 'doctor'], ['rec', 'receptionist'], ['nurse', 'nurse']]) {
    U[key] = await makeUser(models, { org: A, email: `${key}@carea.test`, roleKey: role, firstName: key, lastName: 'Staff' });
    T[key] = (await loginAs(`${key}@carea.test`)).token;
  }
  U.patient = await makeUser(models, { org: A, email: 'patient@carea.test', roleKey: 'patient', firstName: 'Pia', lastName: 'Patient' });
  patA = await makePatient(models, A, 'Pia', 'Patient', { userId: U.patient.user._id });
  patA2 = await makePatient(models, A, 'Other', 'Person');
  T.patient = (await loginAs('patient@carea.test')).token;
  U.adminB = await makeUser(models, { org: B, email: 'admin@careb.test', roleKey: 'org_admin' });
  patB = await makePatient(models, B, 'Bee', 'Patient');
  T.adminB = (await loginAs('admin@careb.test')).token;
  tomorrow = addDays(zonedDateString(new Date(), 'Asia/Kolkata'), 1);
  for (const d of ['doc', 'doc2']) {
    const res = await api().put(`/api/v1/doctors/${U[d].user._id}/profile`).set(bearer(T.admin)).send({ specialty: 'General', consultationFee: 500, slotMinutes: 30, consultationModes: ['in_person'], weeklyAvailability: ALL_DAYS });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
});
after(() => stopTestApp(ctx.db));

const slotsOf = async (doctor, token = T.rec) => (await api().get(`/api/v1/doctors/${U[doctor].user._id}/slots`).query({ date: tomorrow }).set(bearer(token))).body.data.slots;
const book = (token, body) => api().post('/api/v1/appointments').set(bearer(token)).send(body);
const bookMine = (token, body) => api().post('/api/v1/me/appointments').set(bearer(token)).send(body);

test('doctor schedule is validated server-side', async () => {
  const bad = await api().put(`/api/v1/doctors/${U.doc.user._id}/profile`).set(bearer(T.admin)).send({ weeklyAvailability: [{ day: 1, start: '12:00', end: '09:00' }] });
  assert.equal(bad.status, 400);
  const notDoctor = await api().put(`/api/v1/doctors/${U.rec.user._id}/profile`).set(bearer(T.admin)).send({ slotMinutes: 15 });
  assert.equal(notDoctor.status, 404, 'a receptionist is not a doctor');
  const forbidden = await api().put(`/api/v1/doctors/${U.doc.user._id}/profile`).set(bearer(T.patient)).send({ slotMinutes: 15 });
  assert.equal(forbidden.status, 403);
});

test('slots are generated on the grid in the clinic time zone (09:00-12:00 IST, 30 min => 6 slots)', async () => {
  const slots = await slotsOf('doc');
  assert.equal(slots.length, 6);
  assert.equal(slots[0].start, new Date(`${tomorrow}T03:30:00.000Z`).toISOString(), '09:00 IST = 03:30Z');
  assert.ok(slots.every((s) => s.available));
});

test('patients only see bookable doctors; staff see everyone', async () => {
  const forPatient = await api().get('/api/v1/doctors').set(bearer(T.patient));
  assert.equal(forPatient.status, 200);
  assert.deepEqual(forPatient.body.data.map((d) => d.name).sort(), ['doc Staff', 'doc2 Staff']);
  const forStaff = await api().get('/api/v1/doctors').set(bearer(T.rec));
  assert.ok(forStaff.body.data.length >= 2);
});

test('booking: slot validity rules', async () => {
  const slots = await slotsOf('doc');
  const off = await bookMine(T.patient, { doctorUserId: String(U.doc.user._id), start: new Date(new Date(slots[0].start).getTime() + 7 * 60000).toISOString() });
  assert.equal(off.status, 400);
  assert.equal(off.body.error.code, 'NOT_A_SLOT');
  const past = await api().get(`/api/v1/doctors/${U.doc.user._id}/slots`).query({ date: '2020-01-01' }).set(bearer(T.rec));
  assert.equal(past.status, 400);
  const notDoctor = await bookMine(T.patient, { doctorUserId: String(U.rec.user._id), start: slots[0].start });
  assert.equal(notDoctor.status, 404);
  const videoMode = await bookMine(T.patient, { doctorUserId: String(U.doc.user._id), start: slots[0].start, mode: 'video' });
  assert.equal(videoMode.status, 409, 'video is refused for a doctor who only offers in-person visits');
  assert.equal(videoMode.body.error.code, 'MODE_NOT_OFFERED');
});

test('a patient books, the slot disappears, a second booking of the same slot is refused', async () => {
  const slots = await slotsOf('doc');
  const target = slots[1];
  const res = await bookMine(T.patient, { doctorUserId: String(U.doc.user._id), start: target.start, reason: 'Fever' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'scheduled');
  const again = await book(T.rec, { patientId: String(patA2._id), doctorUserId: String(U.doc.user._id), start: target.start });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'SLOT_UNAVAILABLE');
  assert.equal((await slotsOf('doc')).find((s) => s.start === target.start).available, false);
});

test('patients can edit time and reason only on their own upcoming scheduled appointment', async () => {
  const available = (await slotsOf('doc')).filter((slot) => slot.available);
  const created = await bookMine(T.patient, {
    doctorUserId: String(U.doc.user._id), start: available[0].start, reason: 'Initial reason',
  });
  assert.equal(created.status, 201);

  const moved = await api().post(`/api/v1/me/appointments/${created.body.data.id}/reschedule`).set(bearer(T.patient)).send({
    start: available[1].start, reason: 'Updated reason',
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.data.start, available[1].start);
  assert.equal(moved.body.data.reason, 'Updated reason');

  const reasonOnly = await api().post(`/api/v1/me/appointments/${created.body.data.id}/reschedule`).set(bearer(T.patient)).send({ reason: '' });
  assert.equal(reasonOnly.status, 200);
  assert.equal(reasonOnly.body.data.start, available[1].start);
  assert.equal(reasonOnly.body.data.reason, '');

  const otherAppointment = await book(T.rec, {
    patientId: String(patA2._id), doctorUserId: String(U.doc.user._id), start: available[2].start,
  });
  assert.equal(otherAppointment.status, 201);
  const forbiddenEdit = await api().post(`/api/v1/me/appointments/${otherAppointment.body.data.id}/reschedule`).set(bearer(T.patient)).send({ reason: 'Should not change' });
  assert.equal(forbiddenEdit.status, 404);

  assert.equal((await api().post(`/api/v1/me/appointments/${created.body.data.id}/cancel`).set(bearer(T.patient)).send({})).status, 200);
  assert.equal((await api().patch(`/api/v1/appointments/${otherAppointment.body.data.id}/status`).set(bearer(T.rec)).send({ status: 'cancelled' })).status, 200);
});

test('CONCURRENCY: five simultaneous bookings of one slot produce exactly one appointment', async () => {
  const slot = (await slotsOf('doc2'))[2];
  const results = await Promise.all(Array.from({ length: 5 }, () => book(T.rec, { patientId: String(patA2._id), doctorUserId: String(U.doc2.user._id), start: slot.start })));
  assert.equal(results.filter((r) => r.status === 201).length, 1, results.map((r) => r.status).join(','));
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409));
  assert.equal(await ctx.models.Appointment.countDocuments({ organizationId: A._id, doctorUserId: U.doc2.user._id, start: new Date(slot.start), active: true }), 1);
});

test('patients can list and cancel only their own appointments; cancelling frees the slot', async () => {
  const mine = await api().get('/api/v1/me/appointments').query({ when: 'upcoming' }).set(bearer(T.patient));
  assert.equal(mine.status, 200);
  assert.ok(mine.body.data.length >= 1 && mine.body.data.every((a) => a.patientId === String(patA._id)));
  const apptId = mine.body.data[0].id;
  const other = await ctx.models.Appointment.findOne({ organizationId: A._id, patientId: patA2._id });
  assert.equal((await api().post(`/api/v1/me/appointments/${other._id}/cancel`).set(bearer(T.patient)).send({})).status, 404);
  const cancel = await api().post(`/api/v1/me/appointments/${apptId}/cancel`).set(bearer(T.patient)).send({});
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.data.status, 'cancelled');
  assert.equal((await api().post(`/api/v1/me/appointments/${apptId}/cancel`).set(bearer(T.patient)).send({})).status, 409, 'already cancelled');
  const slots = await slotsOf('doc');
  assert.equal(slots[1].available, true, 'slot released');
  const rebook = await bookMine(T.patient, { doctorUserId: String(U.doc.user._id), start: slots[1].start });
  assert.equal(rebook.status, 201);
});

test('staff: reschedule, check-in, complete; invalid transitions are refused', async () => {
  const slots = await slotsOf('doc');
  const appt = (await book(T.rec, { patientId: String(patA2._id), doctorUserId: String(U.doc.user._id), start: slots[3].start })).body.data;
  const moved = await api().post(`/api/v1/appointments/${appt.id}/reschedule`).set(bearer(T.rec)).send({ start: slots[4].start });
  assert.equal(moved.status, 200);
  assert.equal(new Date(moved.body.data.start).toISOString(), slots[4].start);
  assert.equal((await slotsOf('doc'))[3].available, true, 'old slot released');
  const noShowEarly = await api().patch(`/api/v1/appointments/${appt.id}/status`).set(bearer(T.rec)).send({ status: 'no_show' });
  assert.equal(noShowEarly.status, 409, 'cannot be a no-show before it starts');
  assert.equal((await api().patch(`/api/v1/appointments/${appt.id}/status`).set(bearer(T.rec)).send({ status: 'checked_in' })).status, 200);
  assert.equal((await api().patch(`/api/v1/appointments/${appt.id}/status`).set(bearer(T.doc)).send({ status: 'completed' })).status, 200);
  const dead = await api().patch(`/api/v1/appointments/${appt.id}/status`).set(bearer(T.rec)).send({ status: 'cancelled' });
  assert.equal(dead.status, 409);
});

test('permissions: patients cannot use staff scheduling; nurses cannot book', async () => {
  const slots = await slotsOf('doc');
  assert.equal((await api().get('/api/v1/appointments').set(bearer(T.patient))).status, 403);
  assert.equal((await book(T.patient, { patientId: String(patA._id), doctorUserId: String(U.doc.user._id), start: slots[5].start })).status, 403);
  assert.equal((await book(T.nurse, { patientId: String(patA._id), doctorUserId: String(U.doc.user._id), start: slots[5].start })).status, 403);
  assert.equal((await api().get('/api/v1/me/appointments').set(bearer(T.rec))).status, 403, 'staff have no patient self-service');
});

test('tenant isolation: another organization cannot see, change or book into these appointments', async () => {
  const listB = await api().get('/api/v1/appointments').set(bearer(T.adminB));
  assert.equal(listB.status, 200);
  assert.equal(listB.body.data.length, 0);
  const any = await ctx.models.Appointment.findOne({ organizationId: A._id });
  assert.equal((await api().patch(`/api/v1/appointments/${any._id}/status`).set(bearer(T.adminB)).send({ status: 'cancelled' })).status, 404);
  const slots = await slotsOf('doc');
  assert.equal((await book(T.adminB, { patientId: String(patB._id), doctorUserId: String(U.doc.user._id), start: slots[5].start })).status, 404, 'doctor of another org does not exist here');
  assert.equal((await book(T.rec, { patientId: String(patB._id), doctorUserId: String(U.doc.user._id), start: slots[5].start })).status, 404, 'patient of another org does not exist here');
});

// ---------------- clinical ----------------
let enc; let rx;
const docPost = (path, body, who = 'doc') => api().post(`/api/v1${path}`).set(bearer(T[who])).send(body);

test('visit note lifecycle: private draft -> sign -> immutable', async () => {
  const draft = await docPost('/encounters', { patientId: String(patA._id), chiefComplaint: 'Cough', vitals: { systolic: 120, diastolic: 80, heartRate: 72 }, diagnoses: [{ description: 'URTI' }], notes: 'Dry cough 3 days' });
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  enc = draft.body.data;
  assert.equal(enc.status, 'draft');
  assert.equal((await api().get(`/api/v1/encounters/${enc._id}`).set(bearer(T.doc2))).status, 404, "another doctor cannot see someone's draft");
  assert.equal((await api().get(`/api/v1/me/records`).set(bearer(T.patient))).body.data.visits.length, 0, 'patients never see drafts');
  assert.equal((await docPost(`/encounters/${enc._id}/sign`, {}, 'nurse')).status, 403, 'nurses cannot sign');
  const badBp = await docPost('/encounters', { patientId: String(patA._id), vitals: { systolic: 70, diastolic: 90 } });
  assert.equal(badBp.status, 400);
  assert.equal((await api().patch(`/api/v1/encounters/${enc._id}`).set(bearer(T.doc)).send({ plan: 'Rest, fluids' })).status, 200);
  assert.equal((await docPost(`/encounters/${enc._id}/sign`, {})).status, 200);
  const edit = await api().patch(`/api/v1/encounters/${enc._id}`).set(bearer(T.doc)).send({ notes: 'sneaky edit' });
  assert.equal(edit.status, 409);
  assert.equal(edit.body.error.code, 'ENCOUNTER_SIGNED');
  assert.equal((await docPost(`/encounters/${enc._id}/sign`, {})).status, 409, 'cannot sign twice');
});

test('cannot sign an incomplete record', async () => {
  const empty = (await docPost('/encounters', { patientId: String(patA._id), notes: 'only notes' })).body.data;
  const res = await docPost(`/encounters/${empty._id}/sign`, {});
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INCOMPLETE_RECORD');
});

test('amendment validation: a reason is required and the change must be real', async () => {
  assert.equal((await docPost(`/encounters/${enc._id}/amend`, { reason: 'x', changes: { notes: 'new' } })).status, 400);
  assert.equal((await docPost(`/encounters/${enc._id}/amend`, { reason: 'Wrong duration', changes: { notes: 'Dry cough 3 days' } })).status, 400, 'identical value is not a change');
});

test('amendment by the author succeeds and is auditable', async () => {
  const res = await docPost(`/encounters/${enc._id}/amend`, { reason: 'Corrected symptom duration', changes: { notes: 'Dry cough 5 days' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.version, 2);
  assert.equal(res.body.data.notes, 'Dry cough 5 days');
  const full = (await api().get(`/api/v1/encounters/${enc._id}`).set(bearer(T.doc))).body.data;
  assert.equal(full.amendments.length, 1);
  assert.deepEqual(full.amendments[0].changes.notes, { from: 'Dry cough 3 days', to: 'Dry cough 5 days' });
  const wrongAuthor = await docPost(`/encounters/${enc._id}/amend`, { reason: 'Trying to alter', changes: { plan: 'Different plan' } }, 'doc2');
  assert.equal(wrongAuthor.status, 403);
  assert.ok(await ctx.models.AuditLog.findOne({ organizationId: A._id, action: 'encounter.amended', resourceId: String(enc._id) }));
});

test('patient sees the signed, amended visit (and not internal fields); other roles lack clinical access', async () => {
  const recs = (await api().get('/api/v1/me/records').set(bearer(T.patient))).body.data;
  assert.equal(recs.visits.length, 1);
  assert.equal(recs.visits[0].amended, true);
  assert.ok(!('amendments' in recs.visits[0]) && !('doctorUserId' in recs.visits[0]));
  assert.equal((await api().get(`/api/v1/encounters/${enc._id}`).set(bearer(T.patient))).status, 403);
  assert.equal((await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(T.rec))).status, 403, 'reception has no clinical access');
  assert.equal((await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(T.admin))).status, 403, 'org admin has no clinical access');
  assert.equal((await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(T.adminB))).status, 404, 'other tenant');
});

test('allergies and prescriptions: conflict warning, override, immutability', async () => {
  assert.equal((await docPost(`/patients/${patA._id}/allergies`, { substance: 'Penicillin', reaction: 'Rash', severity: 'severe' }, 'nurse')).status, 201, 'nurses may record allergies');
  assert.equal((await docPost(`/patients/${patA._id}/allergies`, { substance: 'penicillin', severity: 'mild' })).status, 409, 'duplicate');
  const draft = await docPost('/prescriptions', { patientId: String(patA._id), items: [{ medicine: 'Penicillin V 250mg', dosage: '250 mg', frequency: 'Three times daily', durationDays: 5 }] });
  assert.equal(draft.status, 201);
  rx = draft.body.data;
  assert.equal((await docPost('/prescriptions', { patientId: String(patA._id), items: [{ medicine: 'x', dosage: '1', frequency: 'Daily', durationDays: 1 }] }, 'nurse')).status, 403, 'only prescribers');
  const blocked = await docPost(`/prescriptions/${rx._id}/issue`, {});
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'ALLERGY_CONFLICT');
  assert.equal(blocked.body.error.details.conflicts[0].substance, 'Penicillin');
  assert.equal((await api().get('/api/v1/me/records').set(bearer(T.patient))).body.data.prescriptions.length, 0, 'drafts are invisible to patients');
  const issued = await docPost(`/prescriptions/${rx._id}/issue`, { acknowledgeAllergy: true });
  assert.equal(issued.status, 200, JSON.stringify(issued.body));
  assert.match(issued.body.data.rxNumber, /^RX-\d{6}$/);
  assert.ok(issued.body.data.allergyOverride.conflicts.length === 1, 'override is recorded');
  assert.equal((await api().patch(`/api/v1/prescriptions/${rx._id}`).set(bearer(T.doc)).send({ notes: 'edit' })).status, 409, 'issued prescriptions are locked');
  assert.equal((await docPost(`/prescriptions/${rx._id}/issue`, {})).status, 409, 'cannot issue twice');
});

test('a safe prescription issues without a warning; numbers are unique; cancel needs a reason; patient sees issued and cancelled', async () => {
  const draft = (await docPost('/prescriptions', { patientId: String(patA._id), items: [{ medicine: 'Paracetamol 500mg', dosage: '500 mg', frequency: 'Twice daily', durationDays: 3 }] })).body.data;
  const issued = await docPost(`/prescriptions/${draft._id}/issue`, {});
  assert.equal(issued.status, 200);
  assert.notEqual(issued.body.data.rxNumber, (await ctx.models.Prescription.findOne({ _id: rx._id, organizationId: A._id })).rxNumber);
  assert.equal((await docPost(`/prescriptions/${draft._id}/cancel`, { reason: 'x' })).status, 400);
  assert.equal((await docPost(`/prescriptions/${draft._id}/cancel`, { reason: 'Duplicate prescription' }, 'doc2')).status, 403, 'only the prescriber cancels');
  assert.equal((await docPost(`/prescriptions/${draft._id}/cancel`, { reason: 'Duplicate prescription' })).status, 200);
  const mine = (await api().get('/api/v1/me/records').set(bearer(T.patient))).body.data.prescriptions;
  assert.deepEqual(mine.map((r) => r.status).sort(), ['cancelled', 'issued']);
});

test('PHI reads are audited, and Super Admin never sees those events', async () => {
  await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(T.doc));
  const log = await ctx.models.AuditLog.findOne({ organizationId: A._id, action: 'patient.chart.read', actorUserId: U.doc.user._id });
  assert.ok(log);
  assert.equal(log.category, 'phi');
  const root = await makeUser(ctx.models, { email: 'root@care.test', roleKey: null, platformRole: 'super_admin' });
  assert.ok(root.user);
  const { token } = await loginAs('root@care.test');
  const platform = await api().get('/api/v1/platform/audit-logs').query({ limit: 100 }).set(bearer(token));
  assert.ok(platform.body.data.every((l) => l.category !== 'phi'));
  assert.equal((await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(token))).status, 403);
});

test('allergy removal', async () => {
  const chart = (await api().get(`/api/v1/patients/${patA._id}/chart`).set(bearer(T.doc))).body.data;
  const res = await api().delete(`/api/v1/patients/${patA._id}/allergies/${chart.allergies[0]._id}`).set(bearer(T.doc));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 0);
});
