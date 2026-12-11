import { z } from 'zod';
import { ORG_TYPES } from '../models/Organization.js';
import { address, email, isoCountry, optionalPhone, pagingQuery, personName, roleKey } from './common.js';

export const updateOrganization = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  type: z.enum(ORG_TYPES).optional(),
  contactEmail: z.union([email, z.literal('')]).optional(),
  contactPhone: optionalPhone,
  country: isoCountry.optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  address: address.optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #0878C9').optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const inviteMember = z.object({
  email,
  firstName: personName,
  lastName: personName,
  phone: optionalPhone,
  roleKey,
}).strict();

export const updateMember = z.object({
  roleKey: roleKey.optional(),
  status: z.enum(['active', 'suspended']).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const memberQuery = pagingQuery.extend({
  role: roleKey.optional(),
  status: z.enum(['active', 'suspended']).optional(),
});
