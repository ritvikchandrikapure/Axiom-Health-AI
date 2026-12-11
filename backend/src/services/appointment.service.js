import { withOrganizationBookingLock } from '../utils/organizationBookingLock.js';
import { LIVE_ORGANIZATION_STATUSES, RETIRED_DEMO_SLUG } from '../utils/organizationLifecycle.js';
import { runInTransaction } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { Appointment, DoctorProfile, Patient, Organization } from '../models/index.js';
import { emitToAppointment, notifyParticipants } from '../realtime/registry.js';
import { checkTransition, isActiveStatus, patientCanCancel } from '../utils/appointmentRules.js';
import { DEFAULT_CONSULTATION_MODES, fromMinor, isOnlineMode, planPayment } from '../utils/consultationRules.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';
import { addDays, zonedDateString, zonedToUtc } from '../utils/slots.js';
import { tenantRepo, scopeFilter } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';
import { isDuplicateKey, patientMap, userNameMap } from './care.helpers.js';
import { assertDoctor, slotsFor } from './doctor.service.js';
import * as payments from './payment.service.js';

const PATIENT_LEAD_MINUTES = 60; // patients cannot book a slot starting within the next hour
const MAX_UPCOMING_PER_PATIENT = 10;

const repo = (auth) => tenantRepo(Appointment, auth.organizationId);

export async function decorate(auth, rows) {
  const [people, doctors] = await Promise.all([patientMap(auth, rows.map((r) => r.patientId)), userNameMap(rows.map((r) => r.doctorUserId))]);
  return rows.map((a) => {
    const p = people.get(String(a.patientId));
    const online = isOnlineMode(a.mode);
    const hasFee = online || (a.paymentStatus && a.paymentStatus !== 'not_required');
    return {
      id: String(a._id), start: a.start, end: a.end, status: a.status, mode: a.mode, reason: a.reason,
      patientId: String(a.patientId), patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown patient', patientMrn: p?.mrn,
      doctorUserId: String(a.doctorUserId), doctorName: doctors.get(String(a.doctorUserId)) ?? 'Doctor',
      bookedVia: a.bookedVia, cancelReason: a.cancelReason, checkedInAt: a.checkedInAt, completedAt: a.completedAt,
      ...(hasFee && {
        paymentStatus: a.paymentStatus, paymentMode: a.paymentMode, amountMinor: a.amountMinor, amount: a.amountMinor == null ? undefined : fromMinor(a.amountMinor),
        paymentDueAt: a.paymentDueAt,
      }),
      ...(online && { online: true, requestStatus: a.online?.requestStatus, declineReason: a.online?.declineReason, endedAt: a.online?.endedAt }),
    };
  });
}

/** Chat/video need the doctor to offer them AND to have a fee: online consultations are never free. */
function assertModeOffered(profile, mode) {
  const configured = profile?.consultationModes?.length ? profile.consultationModes : DEFAULT_CONSULTATION_MODES;
  if (!configured.includes(mode)) throw conflict(`This doctor does not offer ${mode.replace('_', '-')} consultations`, 'MODE_NOT_OFFERED');
  if (isOnlineMode(mode) && !(Number(profile?.consultationFee) > 0)) {
    throw conflict('This doctor has not set a consultation fee, so online consultations are not available yet.', 'ONLINE_FEE_REQUIRED');
  }
}

/** Turns a payment plan into the fields stored on the appointment. */
function planFields(plan, online) {
  return {
    paymentStatus: plan.paymentStatus, amountMinor: plan.amountMinor,
    ...(plan.paymentMode && { paymentMode: plan.paymentMode }),
    ...(plan.paymentDueAt && { paymentDueAt: plan.paymentDueAt }),
    ...(online && { online: { requestStatus: 'pending' } }),
  };
}
const providerOf = (plan) => (plan.paymentMode === 'online' ? 'demo' : 'offline');
function planOrThrow(profile, args) {
  const plan = planPayment({ ...args, feeRupees: profile?.consultationFee, windowMinutes: getEnv().PAYMENT_WINDOW_MINUTES });
  if (plan.error) throw conflict('This doctor has not set a consultation fee, so online consultations are not available yet.', 'ONLINE_FEE_REQUIRED');
  if (plan.paymentMode === 'online' && !getEnv().DEMO_PAYMENTS_ENABLED) {
    throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payments are not available right now. Choose to pay at the clinic, or try again later.');
  }
  return plan;
}

async function createBooking(auth, { patient, doctorUserId, start, reason, mode = 'in_person', paymentMode, via }, ctx) {
  if (patient.status !== 'active') throw conflict('This patient record is inactive', 'PATIENT_INACTIVE');
  await assertDoctor(auth, doctorUserId);
  const online = isOnlineMode(mode);
  if (online && via !== 'patient') throw badRequest('Online consultations are booked and paid for by the patient', undefined, 'ONLINE_REQUIRES_PATIENT');
  const profile = await tenantRepo(DoctorProfile, auth.organizationId).findOne({ userId: doctorUserId }).lean();
  assertModeOffered(profile, mode);
  // The amount is ALWAYS calculated here from the doctor's current fee. The client never sends a price.
  // Staff bookings are always "pay at the clinic"; patients choose (online consultations are always paid online).
  const plan = planOrThrow(profile, { mode, paymentMode: via === 'patient' ? paymentMode : 'offline' });
  const date = zonedDateString(start, auth.organization.timezone);
  const { slots, slotMinutes } = await slotsFor(auth, doctorUserId, date, { minLeadMinutes: via === 'patient' ? PATIENT_LEAD_MINUTES : 0 });
  const slot = slots.find((s) => s.start === start.toISOString());
  if (!slot) throw badRequest('That is not one of the doctor\'s bookable times', undefined, 'NOT_A_SLOT');
  if (!slot.available) throw conflict('That time is no longer available. Please pick another slot.', 'SLOT_UNAVAILABLE');

  const upcoming = await repo(auth).count({ patientId: patient._id, active: true, start: { $gte: new Date() } });
  if (upcoming >= MAX_UPCOMING_PER_PATIENT) throw conflict('This patient already has the maximum number of upcoming appointments', 'TOO_MANY_APPOINTMENTS');

  try {
    const doc = {
      patientId: patient._id, doctorUserId, start, end: new Date(start.getTime() + slotMinutes * 60000),
      mode, reason, status: 'scheduled', active: true, bookedBy: auth.userId, bookedVia: via, ...planFields(plan, online),
    };
    const doctorName = plan.amountMinor > 0 ? (await userNameMap([doctorUserId])).get(String(doctorUserId)) ?? 'the doctor' : undefined;
    const created = await withOrganizationBookingLock(auth.organizationId, () => runInTransaction(async (session) => {
      const live = await Organization.exists({ _id: auth.organizationId, status: { $in: LIVE_ORGANIZATION_STATUSES }, slug: { $ne: RETIRED_DEMO_SLUG } }).session(session ?? null);
      if (!live) throw forbidden('This provider is not available for new bookings', 'ORGANIZATION_SUSPENDED');
      const appt = await repo(auth).create(doc, { session });
      if (plan.amountMinor > 0) {
        try {
          await payments.createPending(auth.organizationId, { appointment: appt, doctorName: `Dr. ${doctorName}`, amountMinor: plan.amountMinor, provider: providerOf(plan) }, { session });
        } catch (err) {
          if (!session) await repo(auth).deleteById(appt._id); // no transaction available (single-node dev): undo by hand
          throw err;
        }
      }
      return appt;
    }));
    await recordAudit({ ctx, auth, action: 'appointment.booked', resourceType: 'appointment', resourceId: created._id, metadata: { via, doctorUserId, mode, paymentMode: plan.paymentMode, amountMinor: plan.amountMinor } });
    return (await decorate(auth, [created.toObject()]))[0];
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('Someone just booked that time. Please pick another slot.', 'SLOT_TAKEN');
    throw err;
  }
}

export async function bookForPatient(auth, input, ctx) {
  const patient = await tenantRepo(Patient, auth.organizationId).findById(input.patientId);
  if (!patient) throw notFound('Patient not found');
  return createBooking(auth, { patient, ...input, via: 'staff' }, ctx);
}

async function ownPatient(auth) {
  const p = await tenantRepo(Patient, auth.organizationId).findOne({ userId: auth.userId });
  if (!p) throw notFound('No patient profile is linked to your account');
  return p;
}

export async function bookMine(auth, input, ctx) {
  return createBooking(auth, { patient: await ownPatient(auth), ...input, via: 'patient' }, ctx);
}

/** The two people on an appointment, as user ids (the patient only has one when they have a portal login). */
async function participantUserIds(auth, appt) {
  const patient = await tenantRepo(Patient, auth.organizationId).findById(appt.patientId, { select: 'userId' });
  return { patientUserId: patient?.userId ? String(patient.userId) : undefined, doctorUserId: String(appt.doctorUserId) };
}

async function notifyAppointment(auth, appt, kind) {
  notifyParticipants({ organizationId: auth.organizationId, appointmentId: appt._id, ...(await participantUserIds(auth, appt)), kind, by: auth.userId });
}

/** An online appointment was cancelled: refund/void its payment, close the room and tell the other person. Returns the fresh document. */
async function afterCancel(auth, updated, { reason }, ctx) {
  // refund a paid booking / void an unpaid one (no-op when nothing was due)
  await payments.settleOnCancel(auth.organizationId, updated, { reason, by: auth.userId, ctx });
  if (isOnlineMode(updated.mode)) {
    emitToAppointment(auth.organizationId, updated._id, 'consult:ended', { appointmentId: String(updated._id), by: auth.userId, cancelled: true });
    await notifyAppointment(auth, updated, 'cancelled');
  }
  return (await repo(auth).findById(updated._id)) ?? updated;
}

export async function listAppointments(auth, q) {
  const paging = parsePagination(q);
  const filter = {};
  if (q.doctorUserId) filter.doctorUserId = q.doctorUserId;
  if (q.patientId) filter.patientId = q.patientId;
  if (q.status) filter.status = q.status;
  if (q.mode) filter.mode = q.mode;
  const range = { ...(q.from && { $gte: q.from }), ...(q.to && { $lt: q.to }) };
  if (q.date) {
    const tz = auth.organization.timezone;
    range.$gte = zonedToUtc(q.date, '00:00', tz);
    range.$lt = zonedToUtc(addDays(q.date, 1), '00:00', tz);
  }
  const now = new Date();
  if (q.when === 'upcoming') { filter.active = true; range.$gte = range.$gte && range.$gte > now ? range.$gte : now; }
  if (q.when === 'past') filter.$or = [{ start: { $lt: now } }, { active: false }];
  if (Object.keys(range).length) filter.start = range;
  const [rows, total] = await Promise.all([
    repo(auth).find(filter, { sort: { start: q.order === 'desc' ? -1 : 1 }, skip: paging.skip, limit: paging.limit }).lean(),
    repo(auth).count(filter),
  ]);
  return { items: await decorate(auth, rows), meta: pageMeta(paging, total) };
}

export async function listMine(auth, q) {
  const patient = await ownPatient(auth);
  return listAppointments(auth, { ...q, patientId: String(patient._id) });
}

export async function changeStatus(auth, id, { status, reason }, ctx) {
  const appt = await repo(auth).findById(id);
  if (!appt) throw notFound('Appointment not found');
  const manager = auth.permissions.has('appointment:manage');
  // A doctor without scheduling rights may only close out their own appointment.
  if (!manager && !(status === 'completed' && String(appt.doctorUserId) === auth.userId)) throw forbidden();
  const check = checkTransition({ from: appt.status, to: status, start: appt.start });
  if (!check.ok) throw conflict(check.reason, 'INVALID_TRANSITION');

  const now = new Date();
  const $set = { status, active: isActiveStatus(status) };
  if (status === 'checked_in') $set.checkedInAt = now;
  if (status === 'completed') $set.completedAt = now;
  if (status === 'cancelled') Object.assign($set, { cancelledAt: now, cancelledBy: auth.userId, cancelReason: reason });
  if (status === 'completed' && isOnlineMode(appt.mode)) $set['online.endedAt'] = now;
  let updated = await Appointment.findOneAndUpdate(scopeFilter(auth.organizationId, { _id: id, status: appt.status }), { $set }, { new: true, runValidators: true });
  if (!updated) throw conflict('Appointment status changed. Refresh and try again.', 'INVALID_TRANSITION');
  await recordAudit({ ctx, auth, action: `appointment.${status}`, resourceType: 'appointment', resourceId: id, metadata: { from: appt.status, reason } });
  if (status === 'cancelled') updated = await afterCancel(auth, updated, { reason }, ctx);
  if (status === 'completed' && isOnlineMode(appt.mode)) {
    emitToAppointment(auth.organizationId, id, 'consult:ended', { appointmentId: String(id), by: auth.userId });
    await notifyAppointment(auth, updated, 'completed');
  }
  return (await decorate(auth, [updated.toObject()]))[0];
}

export async function cancelMine(auth, id, { reason }, ctx) {
  const patient = await ownPatient(auth);
  const appt = await repo(auth).findOne({ _id: id, patientId: patient._id });
  if (!appt) throw notFound('Appointment not found');
  if (!patientCanCancel(appt)) throw conflict('Only upcoming scheduled appointments can be cancelled. Please contact the clinic.', 'CANNOT_CANCEL');
  const updated = await repo(auth).updateById(id, { $set: { status: 'cancelled', active: false, cancelledAt: new Date(), cancelledBy: auth.userId, cancelReason: reason ?? 'Cancelled by patient' } });
  await recordAudit({ ctx, auth, action: 'appointment.cancelled_by_patient', resourceType: 'appointment', resourceId: id });
  const final = await afterCancel(auth, updated, { reason: reason ?? 'Cancelled by patient' }, ctx);
  return (await decorate(auth, [final.toObject()]))[0];
}

/**
 * Makes sure an appointment that must be paid has a payment record. Online consultations created by an older version of this
 * app (when a doctor without a fee made them "free") are repaired here: they get a real pending payment, or are refused when
 * the doctor still has no fee.
 */
async function ensurePayable(auth, appt) {
  if (await payments.getForAppointment(auth.organizationId, appt._id)) return appt;
  if (!isOnlineMode(appt.mode) || appt.paymentStatus === 'paid') throw conflict('No payment is required for this appointment', 'NO_PAYMENT_REQUIRED');
  const profile = await tenantRepo(DoctorProfile, auth.organizationId).findOne({ userId: appt.doctorUserId }).lean();
  const plan = planOrThrow(profile, { mode: appt.mode, paymentMode: 'online' });
  const name = (await userNameMap([appt.doctorUserId])).get(String(appt.doctorUserId)) ?? 'the doctor';
  return runInTransaction(async (session) => {
    const doc = await repo(auth).updateById(appt._id, { $set: planFields(plan, true) }, { session });
    await payments.createPending(auth.organizationId, { appointment: doc, doctorName: `Dr. ${name}`, amountMinor: plan.amountMinor, provider: 'demo' }, { session });
    return doc;
  });
}

async function ownAppointment(auth, id) {
  const patient = await ownPatient(auth);
  const appt = await repo(auth).findOne({ _id: id, patientId: patient._id });
  if (!appt) throw notFound('Appointment not found');
  return appt;
}

/** Amount, status and receipt for one of my appointments. */
export async function paymentMine(auth, id) {
  const appt = await ownAppointment(auth, id);
  if (appt.paymentStatus === 'not_required' && !isOnlineMode(appt.mode)) throw notFound('No payment is required for this appointment');
  return payments.paymentForPatient(auth, await ensurePayable(auth, appt));
}

/** Pay online for one of my appointments (demo gateway). For an online consultation the doctor receives the request after payment. */
export async function payMine(auth, id, input, ctx) {
  let appt = await ownAppointment(auth, id);
  if (appt.status !== 'scheduled') throw conflict('This appointment can no longer be paid for', 'INVALID_TRANSITION');
  appt = await ensurePayable(auth, appt);
  const { payment, alreadyPaid } = await payments.payDemo(auth, appt, input, ctx);
  const fresh = await repo(auth).findById(id);
  if (!alreadyPaid && isOnlineMode(appt.mode)) notifyParticipants({ organizationId: auth.organizationId, appointmentId: id, doctorUserId: String(appt.doctorUserId), kind: 'request', by: auth.userId });
  return { payment, appointment: (await decorate(auth, [fresh.toObject()]))[0] };
}

/** Reception or the doctor receives the fee at the clinic (cash / card / UPI) for an appointment marked "pay at clinic". */
export async function collectPayment(auth, id, input, ctx) {
  const appt = await repo(auth).findById(id);
  if (!appt) throw notFound('Appointment not found');
  const payment = await payments.collectOffline(auth, appt, input, ctx);
  const fresh = await repo(auth).findById(id);
  return { payment, appointment: (await decorate(auth, [fresh.toObject()]))[0] };
}

export async function editMineAppointment(auth, id, { start, reason, mode, paymentMode }, ctx) {
  const appt = await ownAppointment(auth, id);
  if (!patientCanCancel(appt)) throw conflict('Only upcoming scheduled appointments can be edited', 'INVALID_TRANSITION');

  const $set = {};
  if (start) {
    const date = zonedDateString(start, auth.organization.timezone);
    const { slots, slotMinutes } = await slotsFor(auth, appt.doctorUserId, date, {
      excludeAppointmentId: id, minLeadMinutes: PATIENT_LEAD_MINUTES,
    });
    const slot = slots.find((s) => s.start === start.toISOString());
    if (!slot) throw badRequest('That is not one of the doctor\'s bookable times', undefined, 'NOT_A_SLOT');
    if (!slot.available) throw conflict('That time is no longer available. Please pick another slot.', 'SLOT_UNAVAILABLE');
    $set.start = start;
    $set.end = new Date(start.getTime() + slotMinutes * 60000);
  }
  if (reason !== undefined) $set.reason = reason;

  // Changing the consultation type and/or how it is paid.
  const $unset = {};
  const modeChange = mode && mode !== appt.mode ? mode : null;
  const payChange = paymentMode && !isOnlineMode(modeChange ?? appt.mode) && paymentMode !== (appt.paymentMode ?? 'offline') ? paymentMode : null;
  const target = modeChange ?? appt.mode;
  let newPlan = null;
  let relabelPaid = false;
  if (modeChange || payChange) {
    const profile = await tenantRepo(DoctorProfile, auth.organizationId).findOne({ userId: appt.doctorUserId }).lean();
    if (modeChange) assertModeOffered(profile, modeChange);
    if (appt.paymentStatus === 'paid') {
      // already paid: the money stays, only the kind of visit changes
      if (payChange) throw conflict('This appointment is already paid', 'ALREADY_PAID');
      $set.mode = target;
      if (isOnlineMode(target) && !isOnlineMode(appt.mode)) $set['online.requestStatus'] = 'pending'; // the doctor must accept it
      if (!isOnlineMode(target)) $unset.online = '';
      relabelPaid = true;
    } else {
      newPlan = planOrThrow(profile, { mode: target, paymentMode: paymentMode ?? appt.paymentMode });
      Object.assign($set, { mode: target }, planFields(newPlan, isOnlineMode(target)));
      if (!newPlan.paymentDueAt) $unset.paymentDueAt = '';
      if (!newPlan.paymentMode) $unset.paymentMode = '';
      if (!isOnlineMode(target)) $unset.online = '';
    }
  }
  if (!Object.keys($set).length) throw badRequest('Nothing to change', undefined, 'NO_CHANGE');

  try {
    const updated = await runInTransaction(async (session) => {
      const doc = await repo(auth).updateById(id, { $set, ...(Object.keys($unset).length && { $unset }) }, { session });
      if (newPlan) {
        await payments.voidPendingRecord(auth.organizationId, id, 'Payment plan changed', { session }); // an unpaid record is replaced, a paid one is never touched
        if (newPlan.amountMinor > 0) {
          const name = (await userNameMap([appt.doctorUserId])).get(String(appt.doctorUserId)) ?? 'the doctor';
          await payments.createPending(auth.organizationId, { appointment: doc, doctorName: `Dr. ${name}`, amountMinor: newPlan.amountMinor, provider: providerOf(newPlan) }, { session });
        }
      } else if (relabelPaid) {
        await payments.renameMode(auth.organizationId, id, target, { session });
      }
      return doc;
    });
    await recordAudit({
      ctx, auth, action: 'appointment.updated_by_patient', resourceType: 'appointment', resourceId: id,
      metadata: { timeChanged: Boolean(start), reasonChanged: reason !== undefined, ...(modeChange && { modeFrom: appt.mode, modeTo: modeChange }), ...(payChange && { paymentMode: payChange }) },
    });
    if (modeChange && (isOnlineMode(modeChange) || isOnlineMode(appt.mode))) {
      const becameRequest = isOnlineMode(modeChange) && updated.paymentStatus === 'paid';
      notifyParticipants({ organizationId: auth.organizationId, appointmentId: id, doctorUserId: String(appt.doctorUserId), kind: becameRequest ? 'request' : 'updated', by: auth.userId });
    }
    return (await decorate(auth, [updated.toObject()]))[0];
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('Someone just booked that time. Please pick another slot.', 'SLOT_TAKEN');
    throw err;
  }
}

export async function reschedule(auth, id, { start }, ctx) {
  const appt = await repo(auth).findById(id);
  if (!appt) throw notFound('Appointment not found');
  if (appt.status !== 'scheduled') throw conflict('Only scheduled appointments can be rescheduled', 'INVALID_TRANSITION');
  const date = zonedDateString(start, auth.organization.timezone);
  const { slots, slotMinutes } = await slotsFor(auth, appt.doctorUserId, date, { excludeAppointmentId: id });
  const slot = slots.find((s) => s.start === start.toISOString());
  if (!slot) throw badRequest('That is not one of the doctor\'s bookable times', undefined, 'NOT_A_SLOT');
  if (!slot.available) throw conflict('That time is no longer available', 'SLOT_UNAVAILABLE');
  try {
    const updated = await repo(auth).updateById(id, { $set: { start, end: new Date(start.getTime() + slotMinutes * 60000) } });
    await recordAudit({ ctx, auth, action: 'appointment.rescheduled', resourceType: 'appointment', resourceId: id, metadata: { from: appt.start, to: start } });
    return (await decorate(auth, [updated.toObject()]))[0];
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('Someone just booked that time. Please pick another slot.', 'SLOT_TAKEN');
    throw err;
  }
}

