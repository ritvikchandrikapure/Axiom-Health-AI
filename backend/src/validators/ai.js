import { z } from 'zod';
import { objectId } from './common.js';

export const chat = z.object({ conversationId: objectId.optional(), acknowledged: z.boolean().optional(), message: z.string().trim().min(1, 'Type a message').max(4000, 'Please keep messages under 4000 characters') }).strict();

export const uploadDocument = z.object({
  patientId: objectId, fileName: z.string().trim().min(1).max(150), contentBase64: z.string().min(20), note: z.string().trim().max(300).optional(),
}).strict();

export const aiSettings = z.object({
  enabled: z.boolean(),
}).strict();

export const usageQuery = z.object({ days: z.coerce.number().int().min(1).max(90).optional() });
