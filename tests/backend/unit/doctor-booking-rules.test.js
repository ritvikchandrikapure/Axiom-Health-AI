import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingStatus, doctorAccountFilter } from '../../../backend/src/utils/doctorBookingRules.js';
const profile = { acceptingAppointments: true, slotMinutes: 15, weeklyAvailability: [{day: 1, start:'09:00', end:'10:00'}], consultationModes: ['in_person'], consultationFee: 0 };
test('hospital and clinic schedules use identical rules; older profiles use schema defaults', () => {
  assert.equal(bookingStatus(profile, true), 'bookable');
  const { acceptingAppointments, slotMinutes, ...legacy } = profile;
  assert.equal(bookingStatus(legacy, true), 'bookable');
});
test('inactive, paused and missing schedules cannot be booked', () => {
  assert.equal(bookingStatus(profile, false), 'account_unavailable');
  assert.equal(bookingStatus({...profile, acceptingAppointments:false}, true), 'paused');
  assert.equal(bookingStatus(null, true), 'schedule_missing');
  assert.equal(bookingStatus({...profile, weeklyAvailability:[]}, true), 'schedule_missing');
});
test('invalid hours, invalid duration and overlapping windows cannot advertise appointments', () => {
  assert.equal(bookingStatus({...profile, slotMinutes:0}, true), 'invalid_schedule');
  assert.equal(bookingStatus({...profile, weeklyAvailability:[{day:1,start:'09:00',end:'09:05'}]}, true), 'invalid_schedule');
  assert.equal(bookingStatus({...profile, weeklyAvailability:[...profile.weeklyAvailability,...profile.weeklyAvailability]}, true), 'invalid_schedule');
});
test('a doctor with only online visit options needs a fee', () => {
  assert.equal(bookingStatus({...profile, consultationModes:['video']}, true), 'visit_unavailable');
  assert.equal(bookingStatus({...profile, consultationModes:['video'], consultationFee:500}, true), 'bookable');
});
test('directory and slots follow the configured email verification policy, excluding invites and deleted accounts', () => {
  assert.deepEqual(doctorAccountFilter(true), {status:'active',deletionScheduledAt:null});
  assert.deepEqual(doctorAccountFilter(false), {status:{$in:['active','pending_verification']},deletionScheduledAt:null});
});
