import { callerContext } from '../middleware/requestContext.js';
import * as ai from '../services/ai.service.js';
import { asyncHandler, ok } from '../utils/http.js';

const ctx = callerContext;
const V = (req) => req.validated;

export const status = asyncHandler(async (req, res) => ok(res, await ai.status(req.auth)));
export const chat = asyncHandler(async (req, res) => ok(res, await ai.chat(req.auth, V(req).body, ctx(req))));
export const listConversations = asyncHandler(async (req, res) => ok(res, await ai.listConversations(req.auth)));
export const getMessages = asyncHandler(async (req, res) => ok(res, await ai.getMessages(req.auth, V(req).params.conversationId)));
export const deleteConversation = asyncHandler(async (req, res) => { await ai.deleteConversation(req.auth, V(req).params.conversationId); ok(res, { deleted: true }); });

export const uploadDocument = asyncHandler(async (req, res) => ok(res, await ai.uploadDocument(req.auth, V(req).body, ctx(req)), undefined, 201));
export const listDocuments = asyncHandler(async (req, res) => ok(res, await ai.listDocuments(req.auth, V(req).params.patientId, ctx(req))));
export const downloadDocument = asyncHandler(async (req, res) => {
  const { buffer, contentType, fileName } = await ai.downloadDocument(req.auth, V(req).params.documentId, ctx(req));
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
});

export const getSettings = asyncHandler(async (req, res) => ok(res, await ai.getSettings(req.auth)));
export const updateSettings = asyncHandler(async (req, res) => ok(res, await ai.updateSettings(req.auth, V(req).body, ctx(req))));
export const orgUsage = asyncHandler(async (req, res) => ok(res, await ai.orgUsage(req.auth, V(req).query.days)));
export const platformUsage = asyncHandler(async (req, res) => ok(res, await ai.platformUsage(V(req).query.days)));
