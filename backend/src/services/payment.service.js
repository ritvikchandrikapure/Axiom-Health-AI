import { randomBytes } from 'node:crypto';
import { runInTransaction } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Appointment, Patient, Payment, nextSequence, unscoped } from '../models/index.js';
import { notifyParticipants } from '../realtime/registry.js';
import { CURRENCY, PAYMENT_METHODS, fromMinor } from '../utils/consultationRules.js';
import { AppError, conflict, notFound } from '../utils/httpErrors.js';
import { scopeFilter, tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';

/**
 * DEMO PAYMENT GATEWAY. No money moves and no card data is ever collected or stored.
 * To go live, replace `payDemo` with a real gateway integration (create order -> verify signature webhook -> mark paid)
 * and keep everything around it (server-calculated amount, one Payment per appointment, atomic pending->paid claim,
 * refund-on-cancel, expiry sweep) exactly as it is.
 */
export { PAYMENT_METHODS };
const receiptNo = async (orgId, session) => `RCPT-${String(await nextSequence(orgId, 'receipt', { session })).padStart(6, '0')}`;

const paymentRepo = (organizationId) => tenantRepo(Payment, organizationId);
const apptRepo = (organizationId) => tenantRepo(Appointment, organizationId);

export const paymentView = (p) => p && ({
  id: String(p._id), appointmentId: String(p.appointmentId), description: p.description, mode: p.mode,
  amountMinor: p.amountMinor, amount: fromMinor(p.amountMinor), currency: p.currency ?? CURRENCY,
  status: p.status, provider: p.provider, method: p.method, receiptNumber: p.receiptNumber, transactionRef: p.transactionRef,
  paidAt: p.paidAt, refundedAt: p.refundedAt, refundReason: p.refundReason, voidedAt: p.voidedAt,
  failedAttempts: p.failedAttempts ?? 0, createdAt: p.createdAt,
});

/** Create the pending payment for a freshly booked online consultation (amount already calculated by the caller from the doctor's fee). */
export async function createPending(organizationId, { appointment, doctorName, amountMinor, provider = 'demo' }, { session } = {}) {
  const online = appointment.mode === 'chat' || appointment.mode === 'video';
  const fields = {
    mode: appointment.mode, amountMinor, currency: CURRENCY, status: 'pending', provider,
    description: online ? `Online ${appointment.mode} consultation with ${doctorName}` : `In-person consultation with ${doctorName}`,
  };
  // An appointment has ONE payment record. If it was switched online -> in-person (refunded) and back, reuse that record.
  const old = await Payment.findOne(scopeFilter(organizationId, { appointmentId: appointment._id })).session(session ?? null);
  if (old && ['refunded', 'void'].includes(old.status)) {
    return Payment.findOneAndUpdate(scopeFilter(organizationId, { _id: old._id }), {
      $set: { ...fields, failedAttempts: 0 },
      $unset: { method: '', receiptNumber: '', transactionRef: '', paidAt: '', paidBy: '', refundedAt: '', refundReason: '', voidedAt: '', voidReason: '', lastFailureReason: '', lastAttemptAt: '' },
    }, { new: true, ...(session ? { session } : {}) });
  }
  return paymentRepo(organizationId).create({
    appointmentId: appointment._id, patientId: appointment.patientId, doctorUserId: appointment.doctorUserId, ...fields,
  }, { session });
}

/** chat <-> video: keep the same paid record, just relabel it. */
export async function renameMode(organizationId, appointmentId, mode, { session } = {}) {
  const p = await Payment.findOne(scopeFilter(organizationId, { appointmentId })).session(session ?? null);
  if (!p) return;
  await Payment.updateOne(scopeFilter(organizationId, { _id: p._id }), { $set: { mode, description: String(p.description ?? '').replace(/^(Online \w+|In-person) consultation/, mode === 'in_person' ? 'In-person consultation' : `Online ${mode} consultation`) } }, session ? { session } : undefined);
}

/** Online consultation switched back to an in-person visit: refund (or void) the payment but keep the appointment. */
export async function releaseForInPerson(organizationId, appointment, { by, ctx } = {}) {
  await settleOnCancel(organizationId, appointment, { reason: 'Changed to an in-person visit', by, ctx });
}

export async function getForAppointment(organizationId, appointmentId) {
  return paymentRepo(organizationId).findOne({ appointmentId }).lean();
}

export async function paymentForPatient(auth, appointment) {
  const p = await getForAppointment(auth.organizationId, appointment._id);
  if (!p) throw notFound('No payment is required for this appointment');
  return paymentView(p);
}

/** Release an unpaid booking: payment void, appointment cancelled, slot freed. Safe to call twice. */
async function voidUnpaid(organizationId, appointment, reason, { by, ctx } = {}) {
  const now = new Date();
  const claimed = await Payment.findOneAndUpdate(
    scopeFilter(organizationId, { appointmentId: appointment._id, status: 'pending' }),
    { $set: { status: 'void', voidedAt: now, voidReason: reason } }, { new: true },
  );
  if (!claimed) {
    const current = await getForAppointment(organizationId, appointment._id);
    if (current?.status !== 'void') return false; // it was paid (or has no payment) in the meantime: leave it alone
  }
  await Appointment.findOneAndUpdate(
    scopeFilter(organizationId, { _id: appointment._id, paymentStatus: 'pending' }),
    { $set: { status: 'cancelled', active: false, paymentStatus: 'void', cancelledAt: now, cancelReason: reason }, $unset: { paymentDueAt: '' } },
  );
  await recordAudit({ ctx, organizationId, userId: by, action: 'payment.voided', resourceType: 'appointment', resourceId: appointment._id, metadata: { reason } });
  return true;
}

/**
 * The patient pays for their own pending online consultation.
 * `simulate: 'failure'` exercises the declined path; there is no real card handling here.
 */
export async function payDemo(auth, appointment, { method, simulate = 'success' }, ctx) {
  const env = getEnv();
  if (!env.DEMO_PAYMENTS_ENABLED) throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payments are not available right now. Please contact the clinic.');
  const orgId = auth.organizationId;
  const payment = await getForAppointment(orgId, appointment._id);
  if (!payment) throw conflict('No payment is required for this appointment', 'NO_PAYMENT_REQUIRED');
  if (payment.status === 'paid') return { payment: paymentView(payment), alreadyPaid: true }; // double-click / retry: same result
  if (payment.status !== 'pending') throw conflict('This payment can no longer be made. Please book again.', 'PAYMENT_CLOSED');
  if (payment.provider === 'offline') throw conflict('This appointment is set to be paid at the clinic. Change it to online payment first if you want to pay now.', 'PAY_AT_CLINIC');

  if (appointment.paymentDueAt && appointment.paymentDueAt <= new Date()) {
    await voidUnpaid(orgId, appointment, 'Payment not completed in time', { by: auth.userId, ctx });
    throw conflict('The payment window has expired and the slot was released. Please book again.', 'PAYMENT_EXPIRED');
  }

  const now = new Date();
  if (simulate === 'failure') {
    await Payment.updateOne(scopeFilter(orgId, { _id: payment._id }), { $inc: { failedAttempts: 1 }, $set: { lastFailureReason: 'Payment declined (demo)', lastAttemptAt: now } });
    await recordAudit({ ctx, auth, action: 'payment.declined', resourceType: 'appointment', resourceId: appointment._id, metadata: { method, demo: true } });
    throw new AppError(402, 'PAYMENT_DECLINED', 'The demo payment was declined. You have not been charged. Please try again.');
  }

  const paid = await runInTransaction(async (session) => {
    const receiptNumber = await receiptNo(orgId, session);
    // Atomic claim: exactly one of {this call, a concurrent call, the expiry sweeper} can move the payment out of "pending".
    const claimed = await Payment.findOneAndUpdate(
      scopeFilter(orgId, { _id: payment._id, status: 'pending' }),
      { $set: { status: 'paid', method, paidAt: now, paidBy: auth.userId, receiptNumber, transactionRef: `DEMO-${randomBytes(5).toString('hex').toUpperCase()}`, lastAttemptAt: now } },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!claimed) return null;
    await apptRepo(orgId).updateById(appointment._id, { $set: { paymentStatus: 'paid' }, $unset: { paymentDueAt: '' } }, { session });
    return claimed;
  });
  if (!paid) {
    const latest = await getForAppointment(orgId, appointment._id);
    if (latest?.status === 'paid') return { payment: paymentView(latest), alreadyPaid: true };
    throw conflict('This payment can no longer be made. Please book again.', 'PAYMENT_CLOSED');
  }
  await recordAudit({ ctx, auth, action: 'payment.paid', resourceType: 'appointment', resourceId: appointment._id, metadata: { method, amountMinor: paid.amountMinor, receiptNumber: paid.receiptNumber, demo: true } });
  return { payment: paymentView(paid.toObject()), alreadyPaid: false };
}

/**
 * Called whenever an online appointment is cancelled or declined.
 * paid -> refunded (demo refund); pending -> void; nothing to do for free consultations.
 */
export async function settleOnCancel(organizationId, appointment, { reason, by, ctx } = {}) {
  if (!appointment || ['not_required', 'void', 'refunded'].includes(appointment.paymentStatus) || !appointment.paymentStatus) return null;
  const now = new Date();
  const refunded = await Payment.findOneAndUpdate(
    scopeFilter(organizationId, { appointmentId: appointment._id, status: 'paid' }),
    { $set: { status: 'refunded', refundedAt: now, refundReason: reason ?? 'Consultation cancelled' } }, { new: true },
  );
  if (refunded) {
    await apptRepo(organizationId).updateById(appointment._id, { $set: { paymentStatus: 'refunded' } });
    await recordAudit({ ctx, organizationId, userId: by, action: 'payment.refunded', resourceType: 'appointment', resourceId: appointment._id, metadata: { amountMinor: refunded.amountMinor, demo: true } });
    return paymentView(refunded.toObject());
  }
  if (['pending', 'offline_due'].includes(appointment.paymentStatus)) {
    const voided = await Payment.findOneAndUpdate(
      scopeFilter(organizationId, { appointmentId: appointment._id, status: 'pending' }),
      { $set: { status: 'void', voidedAt: now, voidReason: reason ?? 'Consultation cancelled' } }, { new: true },
    );
    await apptRepo(organizationId).updateById(appointment._id, { $set: { paymentStatus: 'void' }, $unset: { paymentDueAt: '' } });
    return voided ? paymentView(voided.toObject()) : null;
  }
  return null;
}

/**
 * Cross-tenant sweep (the one legitimate unscoped read, like the account-deletion sweep): release online bookings
 * that were never paid so they do not block the doctor's calendar. Returns how many were released.
 */
export async function expireUnpaidBookings(now = new Date(), limit = 200) {
  const due = await unscoped(Appointment.find({ paymentStatus: 'pending', paymentDueAt: { $lte: now }, status: 'scheduled' }))
    .select('organizationId patientId doctorUserId').limit(limit).lean();
  let released = 0;
  for (const appt of due) {
    try {
      if (await voidUnpaid(String(appt.organizationId), appt, 'Payment not completed in time')) {
        released++;
        const patient = await tenantRepo(Patient, String(appt.organizationId)).findById(appt.patientId, { select: 'userId' });
        notifyParticipants({ organizationId: appt.organizationId, appointmentId: appt._id, patientUserId: patient?.userId, doctorUserId: appt.doctorUserId, kind: 'expired' });
      }
    } catch (err) {
      logger.error('payment_expiry_failed', { appointmentId: String(appt._id), error: err.message });
    }
  }
  return released;
}

/** Reception/doctor receives the money at the clinic for an appointment the patient chose to pay offline. */
export async function collectOffline(auth, appointment, { method }, ctx) {
  if (appointment.paymentStatus === 'paid') throw conflict('This appointment is already paid', 'ALREADY_PAID');
  if (appointment.paymentStatus !== 'offline_due') throw conflict('This appointment is not waiting for a payment at the clinic', 'NOT_OFFLINE_DUE');
  if (['cancelled', 'no_show'].includes(appointment.status)) throw conflict('This appointment was cancelled', 'INVALID_TRANSITION');
  const orgId = auth.organizationId;
  const now = new Date();
  const paid = await runInTransaction(async (session) => {
    const receiptNumber = await receiptNo(orgId, session);
    const claimed = await Payment.findOneAndUpdate(
      scopeFilter(orgId, { appointmentId: appointment._id, status: 'pending', provider: 'offline' }),
      { $set: { status: 'paid', method, paidAt: now, paidBy: auth.userId, receiptNumber, transactionRef: `CLINIC-${randomBytes(4).toString('hex').toUpperCase()}` } },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!claimed) return null;
    await apptRepo(orgId).updateById(appointment._id, { $set: { paymentStatus: 'paid' } }, { session });
    return claimed;
  });
  if (!paid) throw conflict('This payment was already handled', 'PAYMENT_CLOSED');
  await recordAudit({ ctx, auth, action: 'payment.collected_offline', resourceType: 'appointment', resourceId: appointment._id, metadata: { method, amountMinor: paid.amountMinor, receiptNumber: paid.receiptNumber } });
  return paymentView(paid.toObject());
}

/** Close a payment that was never completed (used when the plan for an appointment changes). Paid records are never touched. */
export async function voidPendingRecord(organizationId, appointmentId, reason, { session } = {}) {
  await Payment.updateOne(scopeFilter(organizationId, { appointmentId, status: 'pending' }),
    { $set: { status: 'void', voidedAt: new Date(), voidReason: reason } }, session ? { session } : undefined);
}
