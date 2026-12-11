import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONSULTATION_MODES, cleanMessageText, computeAmount, effectiveModes, planPayment, fromMinor, joinWindow, roomState, toMinor } from '../../../backend/src/utils/consultationRules.js';

test('amount is calculated in integer paise from the doctor fee', () => {
  assert.deepEqual(computeAmount(500), { amountMinor: 50000, currency: 'INR', required: true });
  assert.equal(computeAmount(499.5).amountMinor, 49950);
  assert.equal(computeAmount(0.1 + 0.2).amountMinor, 30, 'no floating point drift');
  assert.equal(computeAmount(0).required, false);
  assert.equal(computeAmount(undefined).amountMinor, 0);
  assert.equal(computeAmount(-5).required, false);
  assert.equal(fromMinor(toMinor(1234.56)), 1234.56);
});

const base = { mode: 'video', status: 'scheduled', paymentStatus: 'paid', online: { requestStatus: 'accepted' }, start: new Date('2026-12-10T10:00:00Z'), end: new Date('2026-12-10T10:30:00Z') };
const at = (iso, over = {}, cfg = {}) => roomState({ appointment: { ...base, ...over }, now: new Date(iso), cfg });

test('join window: opens 10 min before, closes 30 min after the scheduled end', () => {
  assert.equal(at('2026-12-10T09:49:00Z').blocked, 'TOO_EARLY');
  assert.equal(at('2026-12-10T09:50:00Z').canJoin, true);
  assert.equal(at('2026-12-10T10:59:00Z').canJoin, true);
  assert.equal(at('2026-12-10T11:01:00Z').blocked, 'WINDOW_CLOSED');
  assert.equal(at('2026-12-01T00:00:00Z', {}, { enforce: false }).canJoin, true);
  assert.equal(joinWindow({ start: base.start, end: base.end, now: new Date('2026-12-10T10:10:00Z') }).open, true);
});

test('room is blocked until paid AND accepted, and after cancel/decline/complete', () => {
  const t = '2026-12-10T10:05:00Z';
  assert.equal(at(t, { paymentStatus: 'pending' }).blocked, 'PAYMENT_REQUIRED');
  assert.equal(at(t, { paymentStatus: 'void' }).blocked, 'PAYMENT_EXPIRED');
  assert.equal(at(t, { online: { requestStatus: 'pending' } }).blocked, 'AWAITING_DOCTOR');
  assert.equal(at(t, { online: { requestStatus: 'declined' } }).blocked, 'DECLINED');
  assert.equal(at(t, { status: 'cancelled' }).blocked, 'CANCELLED');
  assert.equal(at(t, { paymentStatus: 'refunded' }).blocked, 'CANCELLED');
  assert.equal(at(t, { status: 'completed' }).blocked, 'COMPLETED');
  assert.equal(at(t, { mode: 'in_person' }).blocked, 'NOT_ONLINE');
});

test('chat text is cleaned and bounded', () => {
  assert.equal(cleanMessageText('  hi\u0000 there \r\n'), 'hi there');
  assert.equal(cleanMessageText('   '), null);
  assert.equal(cleanMessageText(42), null);
  assert.equal(cleanMessageText('x'.repeat(4001)), null);
  assert.equal(cleanMessageText('<script>alert(1)</script>'), '<script>alert(1)</script>', 'stored verbatim; React escapes on render');
});

test('doctors offer in-person, chat and video until they narrow it down', () => {
  assert.deepEqual([...DEFAULT_CONSULTATION_MODES], ['in_person', 'chat', 'video']);
});

test('payment plan: online consultations always need a fee and online payment; in-person can be online or at the clinic', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  assert.deepEqual(planPayment({ mode: 'video', feeRupees: 0 }), { error: 'ONLINE_FEE_REQUIRED' });
  assert.deepEqual(planPayment({ mode: 'chat', feeRupees: undefined }), { error: 'ONLINE_FEE_REQUIRED' });
  const v = planPayment({ mode: 'video', paymentMode: 'offline', feeRupees: 500, now, windowMinutes: 15 });
  assert.deepEqual([v.paymentStatus, v.paymentMode, v.amountMinor], ['pending', 'online', 50000], 'cannot choose offline for video');
  assert.equal(v.paymentDueAt.toISOString(), '2026-12-10T10:15:00.000Z');
  assert.deepEqual(planPayment({ mode: 'in_person', paymentMode: 'offline', feeRupees: 300 }), { paymentStatus: 'offline_due', paymentMode: 'offline', amountMinor: 30000 });
  assert.equal(planPayment({ mode: 'in_person', paymentMode: 'online', feeRupees: 300, now }).paymentStatus, 'pending');
  assert.equal(planPayment({ mode: 'in_person', feeRupees: 300 }).paymentStatus, 'offline_due', 'default is pay at clinic');
  assert.deepEqual(planPayment({ mode: 'in_person', feeRupees: 0 }), { paymentStatus: 'not_required', amountMinor: 0 });
});

test('a doctor without a fee does not offer chat/video', () => {
  assert.deepEqual(effectiveModes(undefined, 0), ['in_person']);
  assert.deepEqual(effectiveModes(['in_person', 'chat', 'video'], 0), ['in_person']);
  assert.deepEqual(effectiveModes(['chat'], 500), ['chat']);
  assert.deepEqual(effectiveModes(undefined, 1), ['in_person', 'chat', 'video']);
});

test('only a PAID online consultation can be entered', () => {
  const base = { mode: 'chat', status: 'scheduled', online: { requestStatus: 'accepted' }, start: new Date('2026-12-10T10:00:00Z'), end: new Date('2026-12-10T10:30:00Z') };
  const t = new Date('2026-12-10T10:05:00Z');
  for (const paymentStatus of ['not_required', 'pending', 'offline_due', undefined]) assert.equal(roomState({ appointment: { ...base, paymentStatus }, now: t }).blocked, 'PAYMENT_REQUIRED', String(paymentStatus));
  assert.equal(roomState({ appointment: { ...base, paymentStatus: 'paid' }, now: t }).canJoin, true);
});
