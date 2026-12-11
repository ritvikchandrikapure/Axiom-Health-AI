import { Router } from 'express';
import { z } from 'zod';
import * as c from '../controllers/ai.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireAnyPermission, requirePermission, requireTenant } from '../middleware/authorize.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/ai.js';
import { objectId } from '../validators/common.js';

const params = (...names) => z.object(Object.fromEntries(names.map((n) => [n, objectId])));

/** AI assistants, document storage, organization AI settings and usage. */
export function aiRoutes() {
  const r = Router();
  const guard = [authenticate, requireTenant];
  const limit = aiLimiter();

  r.get('/ai/status', ...guard, requireAnyPermission('self:ai:use', 'ai:clinical:use', 'ai:org:manage'), c.status);

  r.post('/ai/chat', ...guard, requireAnyPermission('self:ai:use', 'ai:clinical:use'), limit, validate({ body: v.chat }), c.chat);
  r.get('/ai/conversations', ...guard, requireAnyPermission('self:ai:use', 'ai:clinical:use'), c.listConversations);
  r.get('/ai/conversations/:conversationId/messages', ...guard, requireAnyPermission('self:ai:use', 'ai:clinical:use'), validate({ params: params('conversationId') }), c.getMessages);
  r.delete('/ai/conversations/:conversationId', ...guard, requireAnyPermission('self:ai:use', 'ai:clinical:use'), validate({ params: params('conversationId') }), c.deleteConversation);

  r.post('/documents', ...guard, requirePermission('clinical:write'), validate({ body: v.uploadDocument }), c.uploadDocument);
  r.get('/patients/:patientId/documents', ...guard, requirePermission('clinical:read'), validate({ params: params('patientId') }), c.listDocuments);
  r.get('/documents/:documentId/download', ...guard, requirePermission('clinical:read'), validate({ params: params('documentId') }), c.downloadDocument);

  r.get('/ai/settings', ...guard, requirePermission('ai:org:manage'), c.getSettings);
  r.put('/ai/settings', ...guard, requirePermission('ai:org:manage'), validate({ body: v.aiSettings }), c.updateSettings);
  r.get('/ai/usage', ...guard, requirePermission('ai:org:manage'), validate({ query: v.usageQuery }), c.orgUsage);

  r.get('/platform/ai-usage', authenticate, requirePermission('ai:platform:read'), validate({ query: v.usageQuery }), c.platformUsage);
  return r;
}
