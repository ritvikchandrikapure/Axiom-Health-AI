import { Router } from 'express';
import * as c from '../controllers/care.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireAnyPermission, requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/care.js';
import { z } from 'zod';
import { objectId } from '../validators/common.js';

const params = (...names) => z.object(Object.fromEntries(names.map((n) => [n, objectId])));

/** Appointments, doctor schedules, visit records, prescriptions, allergies and patient self-service. */
export function careRoutes() {
  const r = Router();
  const guard = [authenticate, requireTenant];
  const canBook = requireAnyPermission('appointment:read', 'self:appointments:manage');

  // doctors & availability
  r.get('/doctors', ...guard, canBook, c.listDoctors);
  r.get('/doctors/:userId/profile', ...guard, requirePermission('appointment:read'), validate({ params: params('userId') }), c.getDoctorProfile);
  r.put('/doctors/:userId/profile', ...guard, requirePermission('appointment:manage'), validate({ params: params('userId'), body: v.doctorProfile }), c.saveDoctorProfile);
  r.get('/doctors/:userId/slots', ...guard, canBook, validate({ params: params('userId'), query: v.slotsQuery }), c.doctorSlots);

  // appointments: staff
  r.get('/appointments', ...guard, requirePermission('appointment:read'), validate({ query: v.appointmentQuery }), c.listAppointments);
  r.post('/appointments', ...guard, requirePermission('appointment:manage'), validate({ body: v.bookStaff }), c.bookAppointment);
  r.patch('/appointments/:appointmentId/status', ...guard, requireAnyPermission('appointment:manage', 'clinical:write'), validate({ params: params('appointmentId'), body: v.changeStatus }), c.changeStatus);
  r.post('/appointments/:appointmentId/reschedule', ...guard, requirePermission('appointment:manage'), validate({ params: params('appointmentId'), body: v.reschedule }), c.reschedule);

  // appointments & records: the signed-in patient
  r.get('/me/appointments', ...guard, requirePermission('self:appointments:manage'), validate({ query: v.appointmentQuery }), c.myAppointments);
  r.post('/me/appointments', ...guard, requirePermission('self:appointments:manage'), validate({ body: v.bookMine }), c.bookMine);
  r.post('/me/appointments/:appointmentId/reschedule', ...guard, requirePermission('self:appointments:manage'), validate({ params: params('appointmentId'), body: v.editMineAppointment }), c.editMineAppointment);
  r.post('/me/appointments/:appointmentId/cancel', ...guard, requirePermission('self:appointments:manage'), validate({ params: params('appointmentId'), body: v.cancelMine }), c.cancelMine);
  r.get('/me/records', ...guard, requirePermission('self:records:read'), c.myRecords);

  // clinical chart
  r.get('/patients/:patientId/chart', ...guard, requirePermission('clinical:read'), validate({ params: params('patientId') }), c.patientChart);
  r.post('/patients/:patientId/allergies', ...guard, requirePermission('clinical:write'), validate({ params: params('patientId'), body: v.allergy }), c.addAllergy);
  r.delete('/patients/:patientId/allergies/:allergyId', ...guard, requirePermission('clinical:write'), validate({ params: params('patientId', 'allergyId') }), c.removeAllergy);

  r.post('/encounters', ...guard, requirePermission('clinical:write'), validate({ body: v.createEncounter }), c.createEncounter);
  r.get('/encounters/:encounterId', ...guard, requirePermission('clinical:read'), validate({ params: params('encounterId') }), c.getEncounter);
  r.patch('/encounters/:encounterId', ...guard, requirePermission('clinical:write'), validate({ params: params('encounterId'), body: v.updateEncounter }), c.updateEncounter);
  r.post('/encounters/:encounterId/sign', ...guard, requirePermission('clinical:sign'), validate({ params: params('encounterId'), body: v.empty }), c.signEncounter);
  r.post('/encounters/:encounterId/amend', ...guard, requirePermission('clinical:sign'), validate({ params: params('encounterId'), body: v.amendEncounter }), c.amendEncounter);

  r.post('/prescriptions', ...guard, requirePermission('clinical:sign'), validate({ body: v.createPrescription }), c.createPrescription);
  r.get('/prescriptions/:prescriptionId', ...guard, requirePermission('clinical:read'), validate({ params: params('prescriptionId') }), c.getPrescription);
  r.patch('/prescriptions/:prescriptionId', ...guard, requirePermission('clinical:sign'), validate({ params: params('prescriptionId'), body: v.updatePrescription }), c.updatePrescription);
  r.post('/prescriptions/:prescriptionId/issue', ...guard, requirePermission('clinical:sign'), validate({ params: params('prescriptionId'), body: v.issuePrescription }), c.issuePrescription);
  r.post('/prescriptions/:prescriptionId/cancel', ...guard, requirePermission('clinical:sign'), validate({ params: params('prescriptionId'), body: v.cancelPrescription }), c.cancelPrescription);
  return r;
}
