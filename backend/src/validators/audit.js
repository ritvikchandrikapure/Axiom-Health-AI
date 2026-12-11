import { z } from 'zod';
import { AUDIT_CATEGORIES } from '../models/AuditLog.js';
import { objectId } from './common.js';

export const auditQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  action: z.string().trim().max(120).optional(),
  category: z.enum(AUDIT_CATEGORIES).optional(),
  actorUserId: objectId.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
