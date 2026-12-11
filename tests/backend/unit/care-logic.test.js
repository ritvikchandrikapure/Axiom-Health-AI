import test from 'node:test';
import assert from 'node:assert/strict';
import { zonedToUtc, zonedDateString, weekdayOf, addDays, generateSlots, validateAvailability, isValidTimeZone } from '../../../backend/src/utils/slots.js';
import { checkTransition, patientCanCancel, isActiveStatus } from '../../../backend/src/utils/appointmentRules.js';
import { findAllergyConflicts, diffFields, rxNumber, AMENDABLE_FIELDS } from '../../../backend/src/utils/clinical.js';

// ---------- time zones ----------
test('India (UTC+5:30, no DST): 10:00 local is 04:30Z', () => {
  assert.equal(zonedToUtc('2026-07-01', '10:00', 'Asia/Kolkata').toISOString(), '2026-07-01T04:30:00.000Z');
  assert.equal(zonedToUtc('2026-01-01', '10:00', 'Asia/Kolkata').toISOString(), '2026-01-01T04:30:00.000Z');
});

test('New York respects daylight saving: summer 09:00 = 13:00Z, winter 09:00 = 14:00Z', () => {
  assert.equal(zonedToUtc('2026-07-01', '09:00', 'America/New_York').toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(zonedToUtc('2026-01-15', '09:00', 'America/New_York').toISOString(), '2026-01-15T14:00:00.000Z');
});

test('DST switch day: 2026-03-08 in New York, 09:00 is already EDT (13:00Z); 2026-11-01 09:00 is EST (14:00Z)', () => {
  assert.equal(zonedToUtc('2026-03-08', '09:00', 'America/New_York').toISOString(), '2026-03-08T13:00:00.000Z');
  assert.equal(zonedToUtc('2026-11-01', '09:00', 'America/New_York').toISOString(), '2026-11-01T14:00:00.000Z');
});

test('zonedDateString gives the LOCAL calendar date, not the UTC one', () => {
  const lateIst = new Date('2026-07-01T20:00:00.000Z'); // 01:30 on 2 July in India
  assert.equal(zonedDateString(lateIst, 'Asia/Kolkata'), '2026-07-02');
  assert.equal(zonedDateString(lateIst, 'UTC'), '2026-07-01');
  assert.equal(zonedDateString(new Date('2026-07-01T02:00:00Z'), 'America/New_York'), '2026-06-30');
});

test('weekdayOf / addDays are calendar-based', () => {
  assert.equal(weekdayOf('2026-11-30'), 1); // Monday
  assert.equal(weekdayOf('2026-12-06'), 0); // Sunday
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('isValidTimeZone', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
});

// ---------- slot generation ----------
const WIN = [{ day: 1, start: '10:00', end: '11:00' }, { day: 1, start: '14:00', end: '15:00' }, { day: 2, start: '09:00', end: '10:00' }];
const farPast = new Date('2026-01-01T00:00:00Z');

test('generates grid slots only inside the windows for that weekday (Mon 2026-11-30)', () => {
  const slots = generateSlots({ date: '2026-11-30', windows: WIN, slotMinutes: 15, tz: 'Asia/Kolkata', now: farPast });
  assert.equal(slots.length, 8); // 4 in the morning + 4 in the afternoon
  assert.equal(slots[0].start, '2026-11-30T04:30:00.000Z'); // 10:00 IST
  assert.equal(slots[3].end, '2026-11-30T05:30:00.000Z'); // 11:00 IST
  assert.ok(slots.every((s) => s.available));
});

test('no slots on a day without windows, and a window shorter than one slot yields nothing', () => {
  assert.deepEqual(generateSlots({ date: '2026-12-01'.replace('01', '06'), windows: WIN, slotMinutes: 15, tz: 'Asia/Kolkata', now: farPast }), []);
  assert.deepEqual(generateSlots({ date: '2026-11-30', windows: [{ day: 1, start: '10:00', end: '10:10' }], slotMinutes: 15, tz: 'UTC', now: farPast }), []);
});

test('booked appointments block every slot they overlap (including partial overlap)', () => {
  const booked = [{ start: new Date('2026-11-30T04:45:00Z'), end: new Date('2026-11-30T05:00:00Z') }]; // 10:15-10:30 IST
  const slots = generateSlots({ date: '2026-11-30', windows: WIN, slotMinutes: 15, tz: 'Asia/Kolkata', booked, now: farPast });
  assert.equal(slots.filter((s) => !s.available).length, 1);
  assert.equal(slots.find((s) => !s.available).start, '2026-11-30T04:45:00.000Z');
  const wide = [{ start: new Date('2026-11-30T04:40:00Z'), end: new Date('2026-11-30T05:05:00Z') }];
  const blocked = generateSlots({ date: '2026-11-30', windows: WIN, slotMinutes: 15, tz: 'Asia/Kolkata', booked: wide, now: farPast }).filter((s) => !s.available);
  assert.equal(blocked.length, 3, 'a long booking blocks all grid slots it touches');
});

test('past slots and slots inside the minimum lead time are unavailable', () => {
  const now = new Date('2026-11-30T04:50:00Z'); // 10:20 IST
  const slots = generateSlots({ date: '2026-11-30', windows: WIN, slotMinutes: 15, tz: 'Asia/Kolkata', now, minLeadMinutes: 30 });
  const firstOpen = slots.find((s) => s.available);
  // 10:20 IST + 30 min lead = 10:50 IST: every morning slot (10:00-10:45) is gone, so the first open slot is 14:00 IST.
  assert.equal(firstOpen.start, '2026-11-30T08:30:00.000Z');
  assert.equal(slots.filter((s) => !s.available).length, 4);
});

test('slot generation across a DST change keeps wall-clock times', () => {
  const slots = generateSlots({ date: '2026-03-08', windows: [{ day: 0, start: '09:00', end: '10:00' }], slotMinutes: 30, tz: 'America/New_York', now: farPast });
  assert.deepEqual(slots.map((s) => s.start), ['2026-03-08T13:00:00.000Z', '2026-03-08T13:30:00.000Z']);
});

test('availability validation', () => {
  assert.deepEqual(validateAvailability([{ day: 1, start: '09:00', end: '12:00' }, { day: 1, start: '14:00', end: '18:00' }]), []);
  assert.ok(validateAvailability([{ day: 1, start: '12:00', end: '09:00' }]).length);
  assert.ok(validateAvailability([{ day: 1, start: '09:00', end: '12:00' }, { day: 1, start: '11:00', end: '13:00' }]).some((p) => /Overlapping/.test(p)));
  assert.ok(validateAvailability([{ day: 9, start: '09:00', end: '12:00' }]).length);
  assert.ok(validateAvailability([{ day: 1, start: '9am', end: '12:00' }]).length);
  assert.ok(validateAvailability([{ day: 1, start: '09:00', end: '09:10' }], 15).length);
});

// ---------- appointment status rules ----------
test('status transitions', () => {
  const past = new Date(Date.now() - 3600_000);
  const future = new Date(Date.now() + 3600_000);
  assert.equal(checkTransition({ from: 'scheduled', to: 'checked_in', start: future }).ok, true);
  assert.equal(checkTransition({ from: 'checked_in', to: 'completed', start: past }).ok, true);
  assert.equal(checkTransition({ from: 'scheduled', to: 'cancelled', start: future }).ok, true);
  for (const dead of ['completed', 'cancelled', 'no_show']) assert.equal(checkTransition({ from: dead, to: 'scheduled', start: past }).ok, false, dead);
  assert.equal(checkTransition({ from: 'completed', to: 'cancelled', start: past }).ok, false, 'terminal states are final');
  assert.equal(checkTransition({ from: 'checked_in', to: 'no_show', start: past }).ok, false, 'arrived patients are not no-shows');
  assert.equal(checkTransition({ from: 'scheduled', to: 'no_show', start: future }).ok, false, 'no-show before start time rejected');
  assert.equal(checkTransition({ from: 'scheduled', to: 'no_show', start: past }).ok, true);
  assert.equal(checkTransition({ from: 'bogus', to: 'completed', start: past }).ok, false);
});

test('patients may cancel only their own scheduled future appointments', () => {
  const future = new Date(Date.now() + 86400_000); const past = new Date(Date.now() - 86400_000);
  assert.equal(patientCanCancel({ status: 'scheduled', start: future }), true);
  assert.equal(patientCanCancel({ status: 'scheduled', start: past }), false);
  assert.equal(patientCanCancel({ status: 'checked_in', start: future }), false);
  assert.equal(patientCanCancel({ status: 'cancelled', start: future }), false);
  assert.equal(isActiveStatus('scheduled') && isActiveStatus('checked_in') && !isActiveStatus('completed'), true);
});

// ---------- clinical safety ----------
const allergies = [{ substance: 'Penicillin', severity: 'severe', reaction: 'Anaphylaxis' }, { substance: 'Sulfa', severity: 'mild' }];

test('allergy conflicts: direct, partial, case-insensitive, and no false alarms', () => {
  const hits = findAllergyConflicts([{ medicine: 'PENICILLIN V 250mg' }, { medicine: 'Paracetamol 500mg' }], allergies);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].substance, 'Penicillin');
  assert.equal(hits[0].severity, 'severe');
  assert.equal(findAllergyConflicts([{ medicine: 'Paracetamol' }, { medicine: 'Ibuprofen 400' }], allergies).length, 0);
  assert.equal(findAllergyConflicts([{ medicine: 'Sulfa drug tablet' }], allergies).length, 1);
  assert.equal(findAllergyConflicts([{ medicine: 'Amoxicillin' }], [{ substance: 'Penicillin' }]).length, 0, 'documented limit: no cross-class knowledge');
});

test('allergy check ignores empty / too-short strings', () => {
  assert.deepEqual(findAllergyConflicts([{ medicine: '' }, { medicine: 'ab' }], [{ substance: '' }, { substance: 'ab' }]), []);
  assert.deepEqual(findAllergyConflicts([], allergies), []);
});

test('amendment diff records only real changes with before/after values', () => {
  const before = { chiefComplaint: 'Cough', notes: 'Dry cough 3 days', vitals: { hr: 80 }, diagnoses: [{ description: 'URTI' }] };
  const after = { notes: 'Dry cough 5 days', vitals: { hr: 80 }, chiefComplaint: 'Cough' };
  const d = diffFields(before, after, AMENDABLE_FIELDS);
  assert.deepEqual(Object.keys(d), ['notes']);
  assert.deepEqual(d.notes, { from: 'Dry cough 3 days', to: 'Dry cough 5 days' });
  assert.deepEqual(diffFields(before, { vitals: { hr: 80 } }, AMENDABLE_FIELDS), {}, 'identical nested values are not changes');
  assert.deepEqual(diffFields(before, { diagnoses: [{ description: 'Bronchitis' }] }, AMENDABLE_FIELDS).diagnoses.from, [{ description: 'URTI' }]);
});

test('prescription numbers', () => { assert.equal(rxNumber(7), 'RX-000007'); assert.equal(rxNumber(123456), 'RX-123456'); });
