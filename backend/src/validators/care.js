import { z } from 'zod';
import { SLOT_LENGTHS } from '../models/DoctorProfile.js';
import { APPOINTMENT_STATUSES } from '../utils/appointmentRules.js';
import { AMENDABLE_FIELDS } from '../utils/clinical.js';
import { validateAvailability } from '../utils/slots.js';
import { CONSULTATION_MODE_CHOICES, PAYMENT_MODES } from '../utils/consultationRules.js';
import { isoDate, objectId } from './common.js';

const trimmed = (max) => z.string().trim().max(max);
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

export const doctorProfile = z.object({
  specialty: trimmed(100).optional(),
  qualifications: trimmed(200).optional(),
  registrationNumber: trimmed(60).optional(),
  bio: trimmed(600).optional(),
  consultationFee: z.coerce.number().min(0).max(1_000_000).optional(),
  slotMinutes: z.coerce.number().refine((n) => SLOT_LENGTHS.includes(n), `Choose one of ${SLOT_LENGTHS.join(', ')} minutes`).optional(),
  acceptingAppointments: z.boolean().optional(),
  consultationModes: z.array(z.enum(CONSULTATION_MODE_CHOICES)).min(1, 'Offer at least one visit type').max(CONSULTATION_MODE_CHOICES.length)
    .refine((list) => new Set(list).size === list.length, 'Each visit type can be listed once').optional(),
  weeklyAvailability: z.array(z.object({ day: z.number().int().min(0).max(6), start: timeStr, end: timeStr }).strict()).max(35).optional(),
}).strict().superRefine((v, ctx) => {
  if (!v.weeklyAvailability) return;
  for (const message of validateAvailability(v.weeklyAvailability, v.slotMinutes ?? 15)) ctx.addIssue({ code: 'custom', path: ['weeklyAvailability'], message });
});

export const slotsQuery = z.object({ date: isoDate });

const startField = z.coerce.date().refine((d) => !Number.isNaN(d.getTime()), 'Invalid date/time');
export const bookStaff = z.object({
  patientId: objectId, doctorUserId: objectId, start: startField, reason: trimmed(500).optional(),
  mode: z.literal('in_person').default('in_person'), // online consultations are booked and paid by the patient themselves
}).strict();
export const bookMine = z.object({
  doctorUserId: objectId, start: startField, reason: trimmed(500).optional(),
  mode: z.enum(CONSULTATION_MODE_CHOICES).default('in_person'),
  paymentMode: z.enum(PAYMENT_MODES).optional(), // in-person only: pay online now, or at the clinic
}).strict();
export const reschedule = z.object({ start: startField }).strict();
export const editMineAppointment = z.object({ start: startField.optional(), reason: trimmed(500).optional(), mode: z.enum(CONSULTATION_MODE_CHOICES).optional(), paymentMode: z.enum(PAYMENT_MODES).optional() }).strict()
  .refine((value) => value.start !== undefined || value.reason !== undefined || value.mode !== undefined || value.paymentMode !== undefined, 'Change the appointment time, type or reason');
export const changeStatus = z.object({ status: z.enum(['checked_in', 'completed', 'cancelled', 'no_show']), reason: trimmed(300).optional() }).strict();
export const cancelMine = z.object({ reason: trimmed(300).optional() }).strict();

export const appointmentQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
  doctorUserId: objectId.optional(), patientId: objectId.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  date: isoDate.optional(), // a calendar day in the ORGANIZATION's time zone
  when: z.enum(['upcoming', 'past']).optional(),
  mode: z.enum(CONSULTATION_MODE_CHOICES).optional(),
});

const n = (min, max) => z.coerce.number().min(min).max(max).optional();
const vitals = z.object({
  systolic: n(40, 300), diastolic: n(20, 200), heartRate: n(20, 300), temperatureC: n(25, 45),
  spo2: n(40, 100), weightKg: n(0.3, 500), heightCm: n(20, 260), respiratoryRate: n(4, 80),
}).strict().refine((v) => !(v.systolic && v.diastolic) || v.systolic > v.diastolic, { message: 'Systolic must be higher than diastolic' });
const diagnoses = z.array(z.object({ description: z.string().trim().min(2).max(200), code: trimmed(20).optional() }).strict()).max(20);
const clinicalFields = {
  chiefComplaint: trimmed(500).optional(), vitals: vitals.optional(), diagnoses: diagnoses.optional(),
  notes: trimmed(10000).optional(), plan: trimmed(4000).optional(),
};
export const createEncounter = z.object({ patientId: objectId, appointmentId: objectId.optional(), ...clinicalFields }).strict();
export const updateEncounter = z.object(clinicalFields).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const amendEncounter = z.object({
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500),
  changes: z.object(Object.fromEntries(AMENDABLE_FIELDS.map((f) => [f, clinicalFields[f]]))).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to amend'),
}).strict();
export const empty = z.object({}).strict();

const rxItem = z.object({
  medicine: z.string().trim().min(2).max(120), dosage: z.string().trim().min(1).max(60), frequency: z.string().trim().min(1).max(60),
  durationDays: z.coerce.number().int().min(1).max(365), instructions: trimmed(200).optional(),
}).strict();
export const createPrescription = z.object({ patientId: objectId, encounterId: objectId.optional(), items: z.array(rxItem).min(1).max(20), notes: trimmed(1000).optional() }).strict();
export const updatePrescription = z.object({ items: z.array(rxItem).min(1).max(20).optional(), notes: trimmed(1000).optional() }).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const issuePrescription = z.object({ acknowledgeAllergy: z.boolean().optional() }).strict();
export const cancelPrescription = z.object({ reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(300) }).strict();

export const allergy = z.object({
  substance: z.string().trim().min(2).max(80), reaction: trimmed(200).optional(), severity: z.enum(['mild', 'moderate', 'severe']).default('moderate'),
}).strict();
