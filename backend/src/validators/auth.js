import { z } from 'zod';
import { ORG_TYPES } from '../models/Organization.js';
import { GENDERS } from '../models/Patient.js';
import { email, password, personName, optionalPhone, isoCountry, pastDate, objectId } from './common.js';

const accept = z.literal(true, { errorMap: () => ({ message: 'You must accept the terms to continue' }) });
const organizationSlug = z.preprocess(
  (value) => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/, 'Enter the hospital code').optional(),
);
const optionalPastDate = z.preprocess(
  (value) => value === '' ? undefined : value,
  pastDate.optional(),
);

export const registerOrganization = z.object({
  organizationName: z.string().trim().min(2).max(120),
  organizationType: z.enum(ORG_TYPES).default('hospital'),
  ownerType: z.enum(['admin', 'solo_doctor']).default('admin'),
  country: isoCountry.default('IN'),
  timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
  firstName: personName,
  lastName: personName,
  email,
  phone: optionalPhone,
  password,
  acceptTerms: accept,
}).strict().superRefine((input, ctx) => {
  if (input.ownerType === 'solo_doctor' && input.organizationType !== 'clinic') {
    ctx.addIssue({ code: 'custom', path: ['ownerType'], message: 'Solo doctor registration is only available for clinics' });
  }
});

export const registerPatient = z.object({
  organizationSlug,
  firstName: personName,
  lastName: personName,
  email,
  phone: optionalPhone,
  dateOfBirth: optionalPastDate,
  gender: z.enum(GENDERS).default('unknown'),
  password,
  acceptTerms: accept,
}).strict().superRefine((input, ctx) => {
  if (input.organizationSlug && !input.dateOfBirth) {
    ctx.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Enter your date of birth to join this clinic' });
  }
});

export const joinOrganization = z.object({
  organizationSlug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/, 'Enter the hospital code'),
  dateOfBirth: optionalPastDate,
  gender: z.enum(GENDERS).default('unknown'),
}).strict();

export const login = z.object({ email, password: z.string().min(1, 'Enter your password').max(128) }).strict();
export const mfaLogin = z.object({
  mfaToken: z.string().min(20).max(4096),
  code: z.string().trim().min(6).max(16),
}).strict();
export const tokenOnly = z.object({ token: z.string().min(20).max(256) }).strict();
export const emailOnly = z.object({ email }).strict();
export const resetPassword = z.object({ token: z.string().min(20).max(256), password }).strict();
export const changePassword = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }).strict();
export const updateProfile = z.object({
  firstName: personName,
  lastName: personName,
  email,
  currentPassword: z.string().min(1).max(128).optional(),
}).strict();
export const deactivateAccount = z.object({ password: z.string().min(1, 'Enter your password').max(128) }).strict();
export const switchOrganization = z.object({ organizationId: objectId }).strict();
export const bookingOrganizationsQuery = z.object({
  search: z.string().trim().max(80).optional(), city: z.string().trim().max(100).optional(),
  type: z.enum(['hospital', 'clinic']).optional(), page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(24).optional(),
}).strict();
export const selectBookingOrganization = z.object({ organizationId: objectId, consent: z.literal(true) }).strict();
export const mfaCode = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }).strict();
export const mfaDisable = z.object({ password: z.string().min(1).max(128), code: z.string().trim().min(6).max(16) }).strict();
