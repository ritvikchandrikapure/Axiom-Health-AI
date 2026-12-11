import { z } from 'zod';

const permissions = z.array(z.string().min(3).max(60)).min(1, 'Select at least one permission').max(100);

export const createRole = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  permissions,
}).strict();

export const updateRole = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  permissions: permissions.optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
