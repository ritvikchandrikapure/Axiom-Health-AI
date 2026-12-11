import { z } from 'zod';
import { BLOOD_GROUPS, GENDERS } from '../models/Patient.js';
import { address, email, optionalPhone, pagingQuery, pastDate, personName } from './common.js';

const emergencyContact = z.object({
  name: z.string().trim().max(120).optional(),
  relationship: z.string().trim().max(60).optional(),
  phone: optionalPhone,
}).strict();

export const createPatient = z.object({
  firstName: personName,
  lastName: personName,
  dateOfBirth: pastDate,
  gender: z.enum(GENDERS).default('unknown'),
  bloodGroup: z.enum(BLOOD_GROUPS).default('unknown'),
  phone: optionalPhone,
  email: z.union([email, z.literal('')]).optional().transform((v) => v || undefined),
  address: address.optional(),
  emergencyContact: emergencyContact.optional(),
}).strict();

export const updatePatient = z.object({
  firstName: personName.optional(),
  lastName: personName.optional(),
  dateOfBirth: pastDate.optional(),
  gender: z.enum(GENDERS).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  phone: optionalPhone,
  email: z.union([email, z.literal('')]).optional().transform((v) => v || undefined),
  address: address.optional(),
  emergencyContact: emergencyContact.optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** What a patient may change about their own record. */
export const updateOwnProfile = z.object({
  dateOfBirth: pastDate.optional(),
  phone: optionalPhone,
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  address: address.optional(),
  emergencyContact: emergencyContact.optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const patientQuery = pagingQuery.extend({ status: z.enum(['active', 'inactive']).optional() });
