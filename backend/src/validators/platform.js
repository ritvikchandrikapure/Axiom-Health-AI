import { z } from 'zod';
import { ORG_STATUSES } from '../models/Organization.js';
import { pagingQuery } from './common.js';

export const orgQuery = pagingQuery.extend({ status: z.enum(ORG_STATUSES).optional() });

export const orgStatus = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500).optional(),
}).strict().refine((v) => v.status !== 'suspended' || Boolean(v.reason), { message: 'A reason is required to suspend an organization', path: ['reason'] });
