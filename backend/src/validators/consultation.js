import { z } from 'zod';
import { CONSULTATION_MODE_CHOICES, MAX_CAPTION_LENGTH, OFFLINE_METHODS, PAYMENT_METHODS } from '../utils/consultationRules.js';
import { objectId } from './common.js';

export const payBody = z.object({
  method: z.enum(PAYMENT_METHODS),
  simulate: z.enum(['success', 'failure']).optional(), // demo gateway only: lets you test a declined payment
}).strict();

export const collectBody = z.object({ method: z.enum(OFFLINE_METHODS) }).strict();

export const declineBody = z.object({ reason: z.string().trim().max(300).optional() }).strict();

export const messagesQuery = z.object({ before: objectId.optional(), limit: z.coerce.number().int().min(1).max(100).optional() });

export const attachmentBody = z.object({
  fileName: z.string().trim().min(1).max(150),
  contentBase64: z.string().min(20),
  caption: z.string().trim().max(MAX_CAPTION_LENGTH).optional(),
}).strict();

export const historyQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  when: z.enum(['upcoming', 'past']).optional(),
  mode: z.enum(CONSULTATION_MODE_CHOICES.filter((m) => m !== 'in_person')).optional(),
});

export const requestsQuery = z.object({ page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional() });
export const empty = z.object({}).strict();
