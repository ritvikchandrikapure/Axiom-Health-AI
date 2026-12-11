import { z } from 'zod';
import { checkPasswordPolicy } from '../utils/password.js';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
export const personName = z.string().trim().min(1, 'Required').max(80);
export const phone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number');
export const optionalPhone = z.union([phone, z.literal('')]).optional().transform((v) => v || undefined);
export const isoCountry = z.string().trim().toUpperCase().length(2, 'Use a 2-letter country code');
export const roleKey = z.string().regex(/^[a-z][a-z0-9_]{1,60}$/, 'Invalid role');

export const password = z.string().max(128, 'Use at most 128 characters').superRefine((v, ctx) => {
  for (const message of checkPasswordPolicy(v).problems) ctx.addIssue({ code: 'custom', message });
});

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((v) => {
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'Enter a valid date');
export const pastDate = isoDate.refine((v) => new Date(`${v}T00:00:00.000Z`) <= new Date(), 'Date cannot be in the future');

export const address = z.object({
  line1: z.string().trim().max(200).optional(),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
}).strict();

export const pagingQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(80).optional(),
});

export const idParam = (name) => z.object({ [name]: objectId });
