import { runInTransaction } from '../config/db.js';
import { Appointment, Encounter, Patient, Prescription, nextSequence } from '../models/index.js';
import { AMENDABLE_FIELDS, diffFields, findAllergyConflicts, rxNumber } from '../utils/clinical.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpErrors.js';
import { scopeFilter, tenantRepo } from '../utils/tenantScope.js';
import { recordAudit } from './audit.service.js';
import { userNameMap } from './care.helpers.js';

const patients = (auth) => tenantRepo(Patient, auth.organizationId);
const encounters = (auth) => tenantRepo(Encounter, auth.organizationId);
const prescriptions = (auth) => tenantRepo(Prescription, auth.organizationId);
const isAuthor = (auth, doc) => String(doc.doctorUserId) === auth.userId;

async function requirePatient(auth, id) {
  const p = await patients(auth).findById(id);
  if (!p) throw notFound('Patient not found');
  return p;
}

// ---------------- encounters ----------------
export async function createEncounter(auth, input, ctx) {
  await requirePatient(auth, input.patientId);
  if (input.appointmentId) {
    const appt = await tenantRepo(Appointment, auth.organizationId).findById(input.appointmentId);
    if (!appt || String(appt.patientId) !== String(input.patientId)) throw badRequest('That appointment does not belong to this patient', undefined, 'APPOINTMENT_MISMATCH');
  }
  const enc = await encounters(auth).create({ ...input, doctorUserId: auth.userId, visitDate: new Date(), status: 'draft' });
  await recordAudit({ ctx, auth, action: 'encounter.created', category: 'phi', resourceType: 'encounter', resourceId: enc._id, metadata: { patientId: input.patientId } });
  return enc.toObject();
}

async function loadEncounter(auth, id) {
  const enc = await encounters(auth).findById(id);
  if (!enc) throw notFound('Visit record not found');
  if (enc.status === 'draft' && !isAuthor(auth, enc)) throw notFound('Visit record not found'); // drafts are private to their author
  return enc;
}

export async function getEncounter(auth, id, ctx) {
  const enc = await loadEncounter(auth, id);
  await recordAudit({ ctx, auth, action: 'encounter.read', category: 'phi', resourceType: 'encounter', resourceId: id, strict: true });
  const names = await userNameMap([enc.doctorUserId, ...enc.amendments.map((a) => a.by)]);
  return { ...enc.toObject(), doctorName: names.get(String(enc.doctorUserId)), amendments: enc.amendments.map((a) => ({ ...a.toObject?.() ?? a, byName: names.get(String(a.by)) })) };
}

export async function updateEncounter(auth, id, input, ctx) {
  const enc = await loadEncounter(auth, id);
  if (enc.status === 'signed') throw conflict('Signed records cannot be edited. Add an amendment instead.', 'ENCOUNTER_SIGNED');
  if (!isAuthor(auth, enc)) throw forbidden('Only the author can edit this draft', 'NOT_AUTHOR');
  const updated = await encounters(auth).updateById(id, input);
  await recordAudit({ ctx, auth, action: 'encounter.updated', category: 'phi', resourceType: 'encounter', resourceId: id, metadata: { fields: Object.keys(input) } });
  return updated.toObject();
}

export async function signEncounter(auth, id, ctx) {
  const enc = await loadEncounter(auth, id);
  if (enc.status === 'signed') throw conflict('This record is already signed', 'ENCOUNTER_SIGNED');
  if (!isAuthor(auth, enc)) throw forbidden('Only the author can sign this record', 'NOT_AUTHOR');
  if (!enc.chiefComplaint || (!enc.diagnoses.length && !enc.notes)) {
    throw badRequest('Add a chief complaint and at least a diagnosis or clinical notes before signing', undefined, 'INCOMPLETE_RECORD');
  }
  const signed = await Encounter.findOneAndUpdate(
    scopeFilter(auth.organizationId, { _id: id, status: 'draft' }),
    { $set: { status: 'signed', signedAt: new Date(), signedBy: auth.userId } },
    { new: true },
  );
  if (!signed) throw conflict('This record was already signed', 'ENCOUNTER_SIGNED');
  await recordAudit({ ctx, auth, action: 'encounter.signed', category: 'phi', resourceType: 'encounter', resourceId: id });
  return signed.toObject();
}

export async function amendEncounter(auth, id, { reason, changes }, ctx) {
  const enc = await loadEncounter(auth, id);
  if (enc.status !== 'signed') throw conflict('Only signed records need an amendment; edit the draft directly', 'NOT_SIGNED');
  if (!isAuthor(auth, enc)) throw forbidden('Only the author can amend this record', 'NOT_AUTHOR');
  const diff = diffFields(enc.toObject(), changes, AMENDABLE_FIELDS);
  if (!Object.keys(diff).length) throw badRequest('Those values are the same as the current record', undefined, 'NO_CHANGES');
  const version = enc.version + 1;
  const updated = await Encounter.findOneAndUpdate(
    scopeFilter(auth.organizationId, { _id: id, status: 'signed', version: enc.version }), // optimistic concurrency
    {
      $set: Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.to])),
      $inc: { version: 1 },
      $push: { amendments: { version, at: new Date(), by: auth.userId, reason, changes: diff } },
    },
    { new: true, runValidators: true },
  );
  if (!updated) throw conflict('This record was changed by someone else. Reload and try again.', 'VERSION_CONFLICT');
  await recordAudit({ ctx, auth, action: 'encounter.amended', category: 'phi', resourceType: 'encounter', resourceId: id, metadata: { version, fields: Object.keys(diff), reason } });
  return updated.toObject();
}

// ---------------- prescriptions ----------------
export async function createPrescription(auth, input, ctx) {
  await requirePatient(auth, input.patientId);
  if (input.encounterId) {
    const enc = await encounters(auth).findById(input.encounterId);
    if (!enc || String(enc.patientId) !== String(input.patientId)) throw badRequest('That visit does not belong to this patient', undefined, 'ENCOUNTER_MISMATCH');
  }
  const rx = await prescriptions(auth).create({ ...input, doctorUserId: auth.userId, status: 'draft' });
  await recordAudit({ ctx, auth, action: 'prescription.drafted', category: 'phi', resourceType: 'prescription', resourceId: rx._id, metadata: { patientId: input.patientId } });
  return rx.toObject();
}

async function loadPrescription(auth, id) {
  const rx = await prescriptions(auth).findById(id);
  if (!rx) throw notFound('Prescription not found');
  if (rx.status === 'draft' && !isAuthor(auth, rx)) throw notFound('Prescription not found');
  return rx;
}

export async function getPrescription(auth, id, ctx) {
  const rx = await loadPrescription(auth, id);
  await recordAudit({ ctx, auth, action: 'prescription.read', category: 'phi', resourceType: 'prescription', resourceId: id, strict: true });
  const [names, patient] = await Promise.all([userNameMap([rx.doctorUserId]), patients(auth).findById(rx.patientId, { select: 'firstName lastName mrn dateOfBirth gender allergies' })]);
  return { ...rx.toObject(), doctorName: names.get(String(rx.doctorUserId)), patient: patient?.toObject() };
}

export async function updatePrescription(auth, id, input, ctx) {
  const rx = await loadPrescription(auth, id);
  if (rx.status !== 'draft') throw conflict('Only drafts can be edited. Cancel and re-issue instead.', 'PRESCRIPTION_LOCKED');
  if (!isAuthor(auth, rx)) throw forbidden('Only the prescriber can edit this draft', 'NOT_AUTHOR');
  const updated = await prescriptions(auth).updateById(id, input);
  await recordAudit({ ctx, auth, action: 'prescription.updated', category: 'phi', resourceType: 'prescription', resourceId: id });
  return updated.toObject();
}

export async function issuePrescription(auth, id, { acknowledgeAllergy }, ctx) {
  const rx = await loadPrescription(auth, id);
  if (rx.status !== 'draft') throw conflict('This prescription is already issued or cancelled', 'PRESCRIPTION_LOCKED');
  if (!isAuthor(auth, rx)) throw forbidden('Only the prescriber can issue this prescription', 'NOT_AUTHOR');
  const patient = await requirePatient(auth, rx.patientId);
  const conflicts = findAllergyConflicts(rx.items, patient.allergies);
  if (conflicts.length && !acknowledgeAllergy) {
    throw conflict('This prescription conflicts with a recorded allergy. Review it, or confirm to override.', 'ALLERGY_CONFLICT', { conflicts });
  }
  const issued = await runInTransaction(async (session) => {
    const seq = await nextSequence(auth.organizationId, 'prescription', { session });
    const $set = { status: 'issued', issuedAt: new Date(), rxNumber: rxNumber(seq), ...(conflicts.length ? { allergyOverride: { acknowledgedBy: auth.userId, conflicts } } : {}) };
    return Prescription.findOneAndUpdate(scopeFilter(auth.organizationId, { _id: id, status: 'draft' }), { $set }, { new: true, ...(session ? { session } : {}) });
  });
  if (!issued) throw conflict('This prescription was already issued', 'PRESCRIPTION_LOCKED');
  await recordAudit({ ctx, auth, action: 'prescription.issued', category: 'phi', resourceType: 'prescription', resourceId: id, metadata: { rxNumber: issued.rxNumber, allergyOverride: conflicts.length > 0 } });
  return issued.toObject();
}

export async function cancelPrescription(auth, id, { reason }, ctx) {
  const rx = await loadPrescription(auth, id);
  if (rx.status !== 'issued') throw conflict('Only issued prescriptions can be cancelled', 'PRESCRIPTION_LOCKED');
  if (!isAuthor(auth, rx)) throw forbidden('Only the prescriber can cancel this prescription', 'NOT_AUTHOR');
  const updated = await prescriptions(auth).updateById(id, { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason } });
  await recordAudit({ ctx, auth, action: 'prescription.cancelled', category: 'phi', resourceType: 'prescription', resourceId: id, metadata: { reason } });
  return updated.toObject();
}

// ---------------- allergies ----------------
export async function addAllergy(auth, patientId, input, ctx) {
  const patient = await requirePatient(auth, patientId);
  if (patient.allergies.some((a) => a.substance.toLowerCase() === input.substance.toLowerCase())) throw conflict('That allergy is already recorded', 'ALLERGY_EXISTS');
  const updated = await patients(auth).updateById(patientId, { $push: { allergies: { ...input, recordedBy: auth.userId, recordedAt: new Date() } } });
  await recordAudit({ ctx, auth, action: 'allergy.added', category: 'phi', resourceType: 'patient', resourceId: patientId, metadata: { substance: input.substance, severity: input.severity } });
  return updated.allergies;
}

export async function removeAllergy(auth, patientId, allergyId, ctx) {
  const updated = await patients(auth).updateById(patientId, { $pull: { allergies: { _id: allergyId } } });
  if (!updated) throw notFound('Patient not found');
  await recordAudit({ ctx, auth, action: 'allergy.removed', category: 'phi', resourceType: 'patient', resourceId: patientId, metadata: { allergyId } });
  return updated.allergies;
}

// ---------------- the chart (clinician view) and "my records" (patient view) ----------------
export async function patientChart(auth, patientId, ctx) {
  const patient = await requirePatient(auth, patientId);
  if (!auth.permissions.has('clinical:read')) {
    throw forbidden('You do not have clinical access', 'FORBIDDEN');
  }
  const [encs, rxs] = await Promise.all([
    encounters(auth).find({ patientId, $or: [{ status: 'signed' }, { doctorUserId: auth.userId }] }, { sort: { visitDate: -1 }, limit: 100 }).lean(),
    prescriptions(auth).find({ patientId, $or: [{ status: { $in: ['issued', 'cancelled'] } }, { doctorUserId: auth.userId }] }, { sort: { createdAt: -1 }, limit: 100 }).lean(),
  ]);
  await recordAudit({ ctx, auth, action: 'patient.chart.read', category: 'phi', resourceType: 'patient', resourceId: patientId, strict: true });
  const names = await userNameMap([...encs.map((e) => e.doctorUserId), ...rxs.map((r) => r.doctorUserId)]);
  const name = (id) => names.get(String(id)) ?? 'Doctor';
  return {
    patient: patient.toObject(),
    allergies: patient.allergies,
    encounters: encs.map((e) => ({ ...e, doctorName: name(e.doctorUserId) })),
    prescriptions: rxs.map((r) => ({ ...r, doctorName: name(r.doctorUserId) })),
  };
}

export async function myRecords(auth, ctx, { limit = 100, skip = 0 } = {}) {
  const patient = await patients(auth).findOne({ userId: auth.userId });
  if (!patient) throw notFound('No patient profile is linked to your account');
  const pid = patient._id;
  const [encs, rxs] = await Promise.all([
    encounters(auth).find({ patientId: pid, status: 'signed' }, { sort: { visitDate: -1, _id: -1 }, limit, skip }).lean(),
    prescriptions(auth).find({ patientId: pid, status: { $in: ['issued', 'cancelled'] } }, { sort: { issuedAt: -1, _id: -1 }, limit, skip }).lean(),
  ]);
  await recordAudit({ ctx, auth, action: 'patient.self_read_records', category: 'phi', resourceType: 'patient', resourceId: pid, strict: true });
  const names = await userNameMap([...encs.map((e) => e.doctorUserId), ...rxs.map((r) => r.doctorUserId)]);
  const name = (id) => names.get(String(id)) ?? 'Doctor';
  return {
    allergies: patient.allergies,
    visits: encs.map((e) => ({ id: String(e._id), visitDate: e.visitDate, doctorName: name(e.doctorUserId), chiefComplaint: e.chiefComplaint, vitals: e.vitals, diagnoses: e.diagnoses, notes: e.notes, plan: e.plan, amended: e.version > 1 })),
    prescriptions: rxs.map((r) => ({ id: String(r._id), rxNumber: r.rxNumber, status: r.status, issuedAt: r.issuedAt, doctorName: name(r.doctorUserId), items: r.items, notes: r.notes, cancelReason: r.cancelReason })),
  };
}
