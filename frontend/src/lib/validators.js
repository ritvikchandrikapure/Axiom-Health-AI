import { z } from 'zod';

/** Client-side mirrors of the backend schemas. The server is the authority; these give instant feedback. */
export const passwordRules = (value = '', email = '') => {
  const local = email.split('@')[0].toLowerCase();
  return [
    { id: 'len', label: 'At least 12 characters', met: value.length >= 12 },
    { id: 'lower', label: 'A lowercase letter', met: /[a-z]/.test(value) },
    { id: 'upper', label: 'An uppercase letter', met: /[A-Z]/.test(value) },
    { id: 'digit', label: 'A number', met: /[0-9]/.test(value) },
    ...(local.length >= 4 ? [{ id: 'email', label: 'Does not contain your email name', met: !value.toLowerCase().includes(local) }] : []),
  ];
};

const email = z.string().trim().toLowerCase().min(1, 'Enter your email address').email('Enter a valid email address').max(254);
const name = (label) => z.string().trim().min(1, `Enter ${label}`).max(80, 'Use at most 80 characters');
const phoneOpt = z.string().trim().regex(/^(\+?[0-9 ()-]{7,20})?$/, 'Enter a valid phone number').optional().or(z.literal(''));
export const password = z.string().max(128, 'Use at most 128 characters').superRefine((v, ctx) => {
  for (const r of passwordRules(v)) if (!r.met) ctx.addIssue({ code: 'custom', message: r.label.startsWith('Does') ? r.label : `Needs ${r.label.toLowerCase()}` });
});
export const pastDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date')
  .refine((v) => { const d = new Date(`${v}T00:00:00.000Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v); }, 'Enter a valid date') // rejects 1990-02-31
  .refine((v) => new Date(`${v}T00:00:00Z`) <= new Date(), 'Date cannot be in the future');
const pastDate = pastDateSchema;
const accept = z.literal(true, { errorMap: () => ({ message: 'You must accept the terms to continue' }) });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export const mfaSchema = z.object({ code: z.string().trim().min(6, 'Enter the 6-digit code or a backup code').max(16) });
export const forgotSchema = z.object({ email });

export const resetSchema = z.object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export const registerOrgSchema = z.object({
  organizationName: z.string().trim().min(2, 'Enter the organization name').max(120),
  organizationType: z.enum(['hospital', 'clinic', 'laboratory', 'pharmacy', 'diagnostic_center', 'other']),
  ownerType: z.enum(['admin', 'solo_doctor']).default('admin'),
  firstName: name('your first name'), lastName: name('your last name'), email, phone: phoneOpt, password,
  acceptTerms: accept,
}).superRefine((input, ctx) => {
  if (input.ownerType === 'solo_doctor' && input.organizationType !== 'clinic') {
    ctx.addIssue({ code: 'custom', path: ['ownerType'], message: 'Solo doctor registration is only available for clinics' });
  }
});

export const registerPatientSchema = z.object({
  organizationSlug: z.preprocess(
    (value) => typeof value === 'string' && !value.trim() ? undefined : value,
    z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/, 'Enter a valid hospital code').optional(),
  ),
  firstName: name('your first name'), lastName: name('your last name'), email, phone: phoneOpt,
  dateOfBirth: z.preprocess((value) => value === '' ? undefined : value, pastDate.optional()),
  gender: z.enum(['female', 'male', 'other', 'unknown']), password, acceptTerms: accept,
}).superRefine((input, ctx) => {
  if (input.organizationSlug && !input.dateOfBirth) {
    ctx.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Enter your date of birth to join this clinic' });
  }
});

export const joinOrganizationSchema = z.object({
  organizationSlug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/, 'Enter a valid hospital code'),
  dateOfBirth: z.preprocess((value) => value === '' ? undefined : value, pastDate.optional()),
  gender: z.enum(['female', 'male', 'other', 'unknown']).default('unknown'),
});

export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: password });

export const patientSchema = z.object({
  firstName: name('a first name'), lastName: name('a last name'), dateOfBirth: pastDate,
  gender: z.enum(['female', 'male', 'other', 'unknown']), bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']),
  phone: phoneOpt, email: z.string().trim().toLowerCase().email('Enter a valid email address').optional().or(z.literal('')),
});

export const inviteSchema = z.object({ firstName: name('a first name'), lastName: name('a last name'), email, phone: phoneOpt, roleKey: z.string().min(1, 'Choose a role') });
export const roleSchema = z.object({
  name: z.string().trim().min(2, 'Enter a role name').max(80),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  permissions: z.array(z.string()).min(1, 'Select at least one permission'),
});
export const orgSettingsSchema = z.object({
  type: z.enum(['hospital', 'clinic', 'laboratory', 'pharmacy', 'diagnostic_center', 'other']),
  name: z.string().trim().min(2, 'Enter the organization name').max(120),
  contactEmail: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
  contactPhone: phoneOpt,
  timezone: z.string().trim().min(1, 'Choose a time zone').max(64),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #0F6B66'),
});
export const suspendSchema = z.object({ reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500) });

/** Run a zod schema and return { values } or { errors: { field: message } } (first message per field). */
export function runSchema(schema, input) {
  const result = schema.safeParse(input);
  if (result.success) return { values: result.data, errors: null };
  const errors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    errors[key] ??= issue.message;
  }
  return { values: null, errors };
}
