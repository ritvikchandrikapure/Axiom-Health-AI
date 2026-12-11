import { callerContext } from '../middleware/requestContext.js';
import * as appts from '../services/appointment.service.js';
import * as clinical from '../services/clinical.service.js';
import * as doctors from '../services/doctor.service.js';
import { asyncHandler, ok } from '../utils/http.js';

const ctx = callerContext;
const V = (req) => req.validated;

// doctors & slots
export const listDoctors = asyncHandler(async (req, res) =>
  ok(res, await doctors.listDoctors(req.auth, { forBooking: !req.auth.permissions.has('appointment:read') })));
export const getDoctorProfile = asyncHandler(async (req, res) => ok(res, await doctors.getProfile(req.auth, V(req).params.userId)));
export const saveDoctorProfile = asyncHandler(async (req, res) => ok(res, await doctors.upsertProfile(req.auth, V(req).params.userId, V(req).body, ctx(req))));
export const doctorSlots = asyncHandler(async (req, res) => {
  const patientView = !req.auth.permissions.has('appointment:read');
  ok(res, await doctors.slotsFor(req.auth, V(req).params.userId, V(req).query.date, { minLeadMinutes: patientView ? 60 : 0 }));
});

// appointments (staff)
export const listAppointments = asyncHandler(async (req, res) => { const { items, meta } = await appts.listAppointments(req.auth, V(req).query); ok(res, items, meta); });
export const bookAppointment = asyncHandler(async (req, res) => ok(res, await appts.bookForPatient(req.auth, V(req).body, ctx(req)), undefined, 201));
export const changeStatus = asyncHandler(async (req, res) => ok(res, await appts.changeStatus(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));
export const reschedule = asyncHandler(async (req, res) => ok(res, await appts.reschedule(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));

// appointments (patient self-service)
export const myAppointments = asyncHandler(async (req, res) => { const { items, meta } = await appts.listMine(req.auth, V(req).query); ok(res, items, meta); });
export const bookMine = asyncHandler(async (req, res) => ok(res, await appts.bookMine(req.auth, V(req).body, ctx(req)), undefined, 201));
export const cancelMine = asyncHandler(async (req, res) => ok(res, await appts.cancelMine(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));
export const editMineAppointment = asyncHandler(async (req, res) => ok(res, await appts.editMineAppointment(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));
export const myRecords = asyncHandler(async (req, res) => ok(res, await clinical.myRecords(req.auth, ctx(req))));

// clinical
export const patientChart = asyncHandler(async (req, res) => ok(res, await clinical.patientChart(req.auth, V(req).params.patientId, ctx(req))));
export const addAllergy = asyncHandler(async (req, res) => ok(res, await clinical.addAllergy(req.auth, V(req).params.patientId, V(req).body, ctx(req)), undefined, 201));
export const removeAllergy = asyncHandler(async (req, res) => ok(res, await clinical.removeAllergy(req.auth, V(req).params.patientId, V(req).params.allergyId, ctx(req))));

export const createEncounter = asyncHandler(async (req, res) => ok(res, await clinical.createEncounter(req.auth, V(req).body, ctx(req)), undefined, 201));
export const getEncounter = asyncHandler(async (req, res) => ok(res, await clinical.getEncounter(req.auth, V(req).params.encounterId, ctx(req))));
export const updateEncounter = asyncHandler(async (req, res) => ok(res, await clinical.updateEncounter(req.auth, V(req).params.encounterId, V(req).body, ctx(req))));
export const signEncounter = asyncHandler(async (req, res) => ok(res, await clinical.signEncounter(req.auth, V(req).params.encounterId, ctx(req))));
export const amendEncounter = asyncHandler(async (req, res) => ok(res, await clinical.amendEncounter(req.auth, V(req).params.encounterId, V(req).body, ctx(req))));

export const createPrescription = asyncHandler(async (req, res) => ok(res, await clinical.createPrescription(req.auth, V(req).body, ctx(req)), undefined, 201));
export const getPrescription = asyncHandler(async (req, res) => ok(res, await clinical.getPrescription(req.auth, V(req).params.prescriptionId, ctx(req))));
export const updatePrescription = asyncHandler(async (req, res) => ok(res, await clinical.updatePrescription(req.auth, V(req).params.prescriptionId, V(req).body, ctx(req))));
export const issuePrescription = asyncHandler(async (req, res) => ok(res, await clinical.issuePrescription(req.auth, V(req).params.prescriptionId, V(req).body, ctx(req))));
export const cancelPrescription = asyncHandler(async (req, res) => ok(res, await clinical.cancelPrescription(req.auth, V(req).params.prescriptionId, V(req).body, ctx(req))));
