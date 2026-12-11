import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Appointment, ChatMessage, MedicalDocument, Patient, Payment, unscoped } from '../models/index.js';
import { emitToAppointment, emitToUser, notifyParticipants } from '../realtime/registry.js';
import { MAX_CAPTION_LENGTH, MAX_MESSAGE_LENGTH, ONLINE_MODES, cleanMessageText, fromMinor, isOnlineMode, roomState } from '../utils/consultationRules.js';
import { decodeUpload, safeFileName } from '../utils/fileSniff.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';
import { isValidId, scopeFilter, tenantRepo } from '../utils/tenantScope.js';
import { changeStatus, decorate } from './appointment.service.js';
import { recordAudit } from './audit.service.js';
import { userNameMap } from './care.helpers.js';
import * as payments from './payment.service.js';
import { getStorage } from './storage.js';

const CLIENT_ID = /^[A-Za-z0-9_-]{8,64}$/;
const CONTENT_TYPES = { pdf: 'application/pdf', png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

const apptRepo = (auth) => tenantRepo(Appointment, auth.organizationId);
const msgRepo = (auth) => tenantRepo(ChatMessage, auth.organizationId);
const joinConfig = () => {
  const e = getEnv();
  return { enforce: e.CONSULT_ENFORCE_JOIN_WINDOW, earlyMinutes: e.CONSULT_JOIN_EARLY_MINUTES, graceMinutes: e.CONSULT_JOIN_GRACE_MINUTES };
};

const messageView = (m) => ({
  id: String(m._id), kind: m.kind, senderRole: m.senderRole, senderUserId: m.senderUserId ? String(m.senderUserId) : undefined,
  body: m.body, createdAt: m.createdAt, clientId: m.clientId,
  ...(m.file?.documentId && { file: { name: m.file.originalName, contentType: m.file.contentType, size: m.file.size } }),
});

/**
 * THE access gate for everything inside a consultation (REST and sockets alike).
 * Only the two people on the appointment may enter: the booked doctor, or the patient it was booked for.
 * Anyone else, including an org admin or a user from another clinic, gets 404 (never confirms the room exists).
 */
export async function getAccess(auth, appointmentId) {
  if (!auth?.organizationId || !isValidId(appointmentId)) throw notFound('Consultation not found');
  const appt = await apptRepo(auth).findById(appointmentId);
  if (!appt || !isOnlineMode(appt.mode)) throw notFound('Consultation not found');
  const a = appt.toObject();

  let role = null;
  let patient = null;
  if (String(a.doctorUserId) === auth.userId && auth.permissions.has('clinical:write')) {
    role = 'doctor';
    patient = await tenantRepo(Patient, auth.organizationId).findById(a.patientId, { select: 'firstName lastName mrn dateOfBirth gender userId' });
  } else if (auth.permissions.has('self:appointments:manage')) {
    patient = await tenantRepo(Patient, auth.organizationId).findById(a.patientId, { select: 'firstName lastName mrn dateOfBirth gender userId' });
    if (patient?.userId && String(patient.userId) === auth.userId) role = 'patient';
  }
  if (!role) throw notFound('Consultation not found');

  return {
    appointment: a, role, patient,
    peerUserId: role === 'doctor' ? (patient?.userId ? String(patient.userId) : undefined) : String(a.doctorUserId),
    state: roomState({ appointment: a, cfg: joinConfig() }),
  };
}

/** A participant who must be allowed to post/call right now. */
async function requireOpenRoom(auth, appointmentId) {
  const access = await getAccess(auth, appointmentId);
  if (!access.state.canJoin) {
    throw new AppError(409, access.state.blocked, access.state.message, access.state.opensAt ? { opensAt: access.state.opensAt, closesAt: access.state.closesAt } : undefined);
  }
  return access;
}

export async function roomInfo(auth, appointmentId) {
  const { appointment: a, role, patient, state } = await getAccess(auth, appointmentId);
  const names = await userNameMap([a.doctorUserId]);
  const doctorName = `Dr. ${names.get(String(a.doctorUserId)) ?? 'Doctor'}`;
  const payment = await payments.getForAppointment(auth.organizationId, a._id);
  return {
    id: String(a._id), role, mode: a.mode, status: a.status, start: a.start, end: a.end, reason: a.reason,
    requestStatus: a.online?.requestStatus, declineReason: a.online?.declineReason, startedAt: a.online?.startedAt, endedAt: a.online?.endedAt,
    paymentStatus: a.paymentStatus, amount: a.amountMinor == null ? undefined : fromMinor(a.amountMinor), receiptNumber: payment?.receiptNumber,
    doctor: { userId: String(a.doctorUserId), name: doctorName },
    patient: { name: patient ? `${patient.firstName} ${patient.lastName}` : 'Patient', ...(role === 'doctor' && { id: String(a.patientId), mrn: patient?.mrn, dateOfBirth: patient?.dateOfBirth, gender: patient?.gender }) },
    state: { canJoin: state.canJoin, readOnly: state.readOnly, blocked: state.blocked, message: state.message, opensAt: state.opensAt, closesAt: state.closesAt },
    serverTime: new Date().toISOString(),
  };
}

/** ICE servers for the WebRTC call. STUN always; TURN only when the deployment configures one. */
export async function rtcConfig(auth, appointmentId) {
  const { appointment: a } = await requireOpenRoom(auth, appointmentId);
  if (a.mode !== 'video') throw conflict('This is a chat consultation. It has no video call.', 'NOT_A_VIDEO_CONSULTATION');
  const env = getEnv();
  const iceServers = [];
  if (env.stunUrls.length) iceServers.push({ urls: env.stunUrls });
  if (env.turnUrls.length) iceServers.push({ urls: env.turnUrls, username: env.WEBRTC_TURN_USERNAME, credential: env.WEBRTC_TURN_CREDENTIAL });
  return { iceServers };
}

// ------------------------------------------------------------------ chat

export async function listMessages(auth, appointmentId, { before, limit = 50 } = {}, ctx) {
  const { appointment: a } = await getAccess(auth, appointmentId);
  const n = Math.min(100, Math.max(1, Number(limit) || 50));
  const rows = await msgRepo(auth).find({ appointmentId: a._id, ...(before ? { _id: { $lt: before } } : {}) }, { sort: { _id: -1 }, limit: n + 1 }).lean();
  const hasMore = rows.length > n;
  const items = rows.slice(0, n).reverse().map(messageView);
  if (!before) await recordAudit({ ctx, auth, action: 'consultation.transcript.read', category: 'phi', resourceType: 'appointment', resourceId: a._id, strict: true });
  return { items, hasMore };
}

async function emitMessage(auth, access, message) {
  const view = messageView(message);
  emitToAppointment(auth.organizationId, access.appointment._id, 'chat:message', view);
  if (access.peerUserId && message.senderRole !== 'system') {
    emitToUser(access.peerUserId, 'consult:update', { organizationId: auth.organizationId, appointmentId: String(access.appointment._id), kind: 'message', by: auth.userId, at: new Date().toISOString() });
  }
  return view;
}

/** Persist a text message from a participant. Resending the same clientId returns the original (no duplicates). */
export async function sendText(auth, appointmentId, { text, clientId }) {
  const access = await requireOpenRoom(auth, appointmentId);
  const body = cleanMessageText(text);
  if (!body) throw badRequest(`Type a message of up to ${MAX_MESSAGE_LENGTH} characters`, undefined, 'INVALID_MESSAGE');
  if (clientId !== undefined && !CLIENT_ID.test(String(clientId))) throw badRequest('Invalid message id', undefined, 'INVALID_MESSAGE');
  try {
    const created = await msgRepo(auth).create({
      appointmentId: access.appointment._id, patientId: access.appointment.patientId, senderUserId: auth.userId, senderRole: access.role,
      kind: 'text', body, ...(clientId && { clientId: String(clientId) }),
    });
    return { message: await emitMessage(auth, access, created), duplicate: false };
  } catch (err) {
    if (err?.code === 11000 && clientId) {
      const existing = await msgRepo(auth).findOne({ appointmentId: access.appointment._id, senderUserId: auth.userId, clientId: String(clientId) }).lean();
      if (existing) return { message: messageView(existing), duplicate: true };
    }
    throw err;
  }
}

async function systemMessage(auth, access, body) {
  const created = await msgRepo(auth).create({
    appointmentId: access.appointment._id, patientId: access.appointment.patientId, senderRole: 'system', kind: 'system', body,
  });
  return emitMessage(auth, access, created);
}

/**
 * Share a medical report (PDF/image) inside the consultation. The bytes go to the storage adapter and a MedicalDocument
 * is created for the patient, so the doctor also finds it in the patient's chart afterwards.
 */
export async function shareFile(auth, appointmentId, { fileName, contentBase64, caption }, ctx) {
  const access = await requireOpenRoom(auth, appointmentId);
  const text = caption === undefined ? undefined : cleanMessageText(caption, MAX_CAPTION_LENGTH) ?? undefined;
  const decoded = decodeUpload(contentBase64, Math.floor(getEnv().AI_MAX_DOCUMENT_MB * 1024 * 1024));
  if (decoded.error) throw badRequest(decoded.error, undefined, 'INVALID_FILE');
  const contentType = CONTENT_TYPES[decoded.type];
  const originalName = safeFileName(fileName);

  const storageKey = await getStorage().put(auth.organizationId, decoded.buffer, contentType);
  let doc;
  try {
    doc = await tenantRepo(MedicalDocument, auth.organizationId).create({
      patientId: access.appointment.patientId, uploadedBy: auth.userId, originalName, contentType, size: decoded.buffer.length,
      sha256: createHash('sha256').update(decoded.buffer).digest('hex'), storageKey, note: 'Shared during an online consultation',
    });
    const created = await msgRepo(auth).create({
      appointmentId: access.appointment._id, patientId: access.appointment.patientId, senderUserId: auth.userId, senderRole: access.role,
      kind: 'file', body: text, file: { documentId: doc._id, originalName, contentType, size: decoded.buffer.length },
    });
    await recordAudit({ ctx, auth, action: 'consultation.file_shared', category: 'phi', resourceType: 'appointment', resourceId: access.appointment._id, metadata: { contentType, size: decoded.buffer.length } });
    return emitMessage(auth, access, created);
  } catch (err) {
    await getStorage().remove(storageKey).catch(() => {}); // do not leave an orphaned file behind
    if (doc) await tenantRepo(MedicalDocument, auth.organizationId).deleteById(doc._id).catch(() => {});
    throw err;
  }
}

export async function downloadFile(auth, appointmentId, messageId, ctx) {
  const { appointment: a } = await getAccess(auth, appointmentId);
  const msg = await msgRepo(auth).findOne({ _id: messageId, appointmentId: a._id, kind: 'file' }).lean();
  if (!msg?.file?.documentId) throw notFound('File not found');
  const doc = await tenantRepo(MedicalDocument, auth.organizationId).findOne({ _id: msg.file.documentId }, { select: '+storageKey' });
  if (!doc) throw notFound('File not found');
  await recordAudit({ ctx, auth, action: 'consultation.file_downloaded', category: 'phi', resourceType: 'document', resourceId: doc._id, strict: true });
  return { buffer: await getStorage().getForOrganization(auth.organizationId, doc.storageKey), contentType: doc.contentType, fileName: doc.originalName };
}

// ------------------------------------------------------------------ doctor: requests, accept / decline, end

const doctorOnly = (auth) => {
  if (!auth.permissions.has('clinical:write') || !auth.permissions.has('appointment:manage')) throw forbidden();
};

/** Paid (or free) online bookings waiting for this doctor's answer. Unpaid bookings are not shown: they may still expire. */
export async function listRequests(auth, q = {}) {
  doctorOnly(auth);
  const paging = parsePagination(q);
  const filter = {
    doctorUserId: auth.userId, mode: { $in: ONLINE_MODES }, status: 'scheduled',
    'online.requestStatus': 'pending', paymentStatus: 'paid', end: { $gt: new Date() },
  };
  const [rows, total] = await Promise.all([
    apptRepo(auth).find(filter, { sort: { start: 1 }, skip: paging.skip, limit: paging.limit }).lean(),
    apptRepo(auth).count(filter),
  ]);
  return { items: await decorate(auth, rows), meta: pageMeta(paging, total) };
}

const NOT_OPEN = { code: 'ALREADY_RESPONDED', message: 'This request was already answered or is no longer open' };

async function ownPendingRequest(auth, appointmentId, extraSet) {
  doctorOnly(auth);
  if (!isValidId(appointmentId)) throw notFound('Consultation request not found');
  const claimed = await Appointment.findOneAndUpdate(
    scopeFilter(auth.organizationId, {
      _id: appointmentId, doctorUserId: auth.userId, mode: { $in: ONLINE_MODES }, status: 'scheduled',
      'online.requestStatus': 'pending', paymentStatus: 'paid',
    }),
    { $set: { 'online.respondedAt': new Date(), 'online.respondedBy': auth.userId, ...extraSet } }, { new: true },
  );
  if (claimed) return claimed;
  const existing = await apptRepo(auth).findOne({ _id: appointmentId, doctorUserId: auth.userId });
  if (!existing || !isOnlineMode(existing.mode)) throw notFound('Consultation request not found');
  if (existing.paymentStatus === 'pending') throw conflict('The patient has not completed payment yet', 'PAYMENT_PENDING');
  throw conflict(NOT_OPEN.message, NOT_OPEN.code);
}

export async function acceptRequest(auth, appointmentId, ctx) {
  const appt = await ownPendingRequest(auth, appointmentId, { 'online.requestStatus': 'accepted' });
  await recordAudit({ ctx, auth, action: 'consultation.accepted', resourceType: 'appointment', resourceId: appt._id });
  const access = await getAccess(auth, appt._id);
  const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: auth.organization.timezone }).format(appt.start);
  await systemMessage(auth, access, `Dr. ${auth.user.lastName} accepted this consultation. It is scheduled for ${when}.`);
  notifyParticipants({ organizationId: auth.organizationId, appointmentId: appt._id, patientUserId: access.peerUserId, doctorUserId: auth.userId, kind: 'accepted', by: auth.userId });
  return (await decorate(auth, [appt.toObject()]))[0];
}

export async function declineRequest(auth, appointmentId, { reason }, ctx) {
  const why = reason?.trim() || 'Declined by the doctor';
  const appt = await ownPendingRequest(auth, appointmentId, {
    'online.requestStatus': 'declined', 'online.declineReason': why,
    status: 'cancelled', active: false, cancelledAt: new Date(), cancelledBy: auth.userId, cancelReason: why,
  });
  await payments.settleOnCancel(auth.organizationId, appt, { reason: `Declined by the doctor: ${why}`, by: auth.userId, ctx });
  await recordAudit({ ctx, auth, action: 'consultation.declined', resourceType: 'appointment', resourceId: appt._id, metadata: { reason: why } });
  const patient = await tenantRepo(Patient, auth.organizationId).findById(appt.patientId, { select: 'userId' });
  notifyParticipants({ organizationId: auth.organizationId, appointmentId: appt._id, patientUserId: patient?.userId, doctorUserId: auth.userId, kind: 'declined', by: auth.userId });
  const fresh = await apptRepo(auth).findById(appt._id);
  return (await decorate(auth, [fresh.toObject()]))[0];
}

/** The doctor closes the consultation: the appointment is completed and the room becomes a read-only transcript. */
export async function endConsultation(auth, appointmentId, ctx) {
  const access = await getAccess(auth, appointmentId);
  if (access.role !== 'doctor') throw forbidden('Only the doctor can end the consultation');
  const a = access.appointment;
  if (a.online?.requestStatus !== 'accepted' || !['scheduled', 'checked_in'].includes(a.status) || a.paymentStatus !== 'paid') {
    throw conflict('This consultation is not in progress', 'INVALID_TRANSITION');
  }
  const updated = await changeStatus(auth, appointmentId, { status: 'completed' }, ctx);
  await systemMessage(auth, access, `Dr. ${auth.user.lastName} ended the consultation.`);
  return updated;
}

/**
 * Online requests the doctor never answered are refunded once the appointment time has passed, so a patient's money is
 * never stuck behind an unanswered request. Cross-tenant sweep; returns how many were closed.
 */
export async function expireUnansweredRequests(now = new Date(), limit = 200) {
  const stale = await unscoped(Appointment.find({
    mode: { $in: ONLINE_MODES }, status: 'scheduled', 'online.requestStatus': 'pending', paymentStatus: 'paid', end: { $lte: now },
  })).limit(limit).lean();
  let closed = 0;
  for (const appt of stale) {
    const org = String(appt.organizationId);
    try {
      const why = 'The doctor did not respond before the appointment time';
      const claimed = await Appointment.findOneAndUpdate(
        scopeFilter(org, { _id: appt._id, status: 'scheduled', 'online.requestStatus': 'pending' }),
        { $set: { status: 'cancelled', active: false, cancelledAt: now, cancelReason: why, 'online.requestStatus': 'declined', 'online.declineReason': why } }, { new: true },
      );
      if (!claimed) continue;
      await payments.settleOnCancel(org, claimed, { reason: why });
      await recordAudit({ organizationId: org, userId: undefined, action: 'consultation.request_expired', resourceType: 'appointment', resourceId: appt._id });
      const patient = await tenantRepo(Patient, org).findById(appt.patientId, { select: 'userId' });
      notifyParticipants({ organizationId: org, appointmentId: appt._id, patientUserId: patient?.userId, doctorUserId: appt.doctorUserId, kind: 'declined' });
      closed++;
    } catch (err) {
      logger.error('consultation_request_expiry_failed', { appointmentId: String(appt._id), error: err.message });
    }
  }
  return closed;
}

// ------------------------------------------------------------------ history

/** Online consultations of the signed-in patient or doctor, with payment details and message counts. */
export async function listHistory(auth, q = {}) {
  const paging = parsePagination(q);
  const filter = { mode: { $in: q.mode ? [q.mode] : ONLINE_MODES } };
  if (auth.permissions.has('self:appointments:manage')) {
    const me = await tenantRepo(Patient, auth.organizationId).findOne({ userId: auth.userId });
    if (!me) throw notFound('No patient profile is linked to your account');
    filter.patientId = me._id;
  } else if (auth.permissions.has('clinical:write')) {
    filter.doctorUserId = auth.userId;
  } else {
    throw forbidden();
  }
  const now = new Date();
  if (q.when === 'upcoming') { filter.active = true; filter.end = { $gte: now }; }
  if (q.when === 'past') filter.$or = [{ end: { $lt: now } }, { active: false }];

  const [rows, total] = await Promise.all([
    apptRepo(auth).find(filter, { sort: { start: -1 }, skip: paging.skip, limit: paging.limit }).lean(),
    apptRepo(auth).count(filter),
  ]);
  const ids = rows.map((r) => r._id);
  const [base, pays, counts] = await Promise.all([
    decorate(auth, rows),
    ids.length ? tenantRepo(Payment, auth.organizationId).find({ appointmentId: { $in: ids } }).lean() : [],
    ids.length ? ChatMessage.aggregate([
      { $match: { organizationId: new mongoose.Types.ObjectId(auth.organizationId), appointmentId: { $in: ids }, kind: { $ne: 'system' } } },
      { $group: { _id: '$appointmentId', count: { $sum: 1 } } },
    ]) : [],
  ]);
  const payBy = new Map(pays.map((p) => [String(p.appointmentId), p]));
  const countBy = new Map(counts.map((c) => [String(c._id), c.count]));
  const items = base.map((a) => {
    const p = payBy.get(a.id);
    return {
      ...a, messageCount: countBy.get(a.id) ?? 0,
      payment: p ? { ...payments.paymentView(p) } : undefined,
    };
  });
  return { items, meta: pageMeta(paging, total) };
}
