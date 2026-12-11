import { Router } from 'express';
import { z } from 'zod';
import * as c from '../controllers/consultation.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/consultation.js';
import { objectId } from '../validators/common.js';

const params = (...names) => z.object(Object.fromEntries(names.map((n) => [n, objectId])));

/**
 * Online consultations. Real-time chat and the WebRTC call travel over Socket.IO (see src/realtime);
 * these REST endpoints cover booking payments, requests, history, report sharing and room state.
 * Room endpoints carry no permission of their own: the service admits only the two people on the appointment (others get 404).
 */
export function consultationRoutes() {
  const r = Router();
  const guard = [authenticate, requireTenant];

  // patient: pay for an online consultation (demo gateway)
  r.get('/me/appointments/:appointmentId/payment', ...guard, requirePermission('self:appointments:manage'), validate({ params: params('appointmentId') }), c.myPayment);
  r.post('/me/appointments/:appointmentId/pay', ...guard, requirePermission('self:appointments:manage'), validate({ params: params('appointmentId'), body: v.payBody }), c.payMine);

  // reception / doctor: receive the fee at the clinic for an appointment marked "pay at clinic"
  r.post('/appointments/:appointmentId/payment/collect', ...guard, requirePermission('appointment:manage'), validate({ params: params('appointmentId'), body: v.collectBody }), c.collect);

  // history (patient: own; doctor: own)
  r.get('/consultations', ...guard, validate({ query: v.historyQuery }), c.history);

  // doctor: consultation requests
  r.get('/consultations/requests', ...guard, requirePermission('appointment:manage'), validate({ query: v.requestsQuery }), c.listRequests);
  r.post('/consultations/:appointmentId/accept', ...guard, requirePermission('appointment:manage'), validate({ params: params('appointmentId'), body: v.empty }), c.accept);
  r.post('/consultations/:appointmentId/decline', ...guard, requirePermission('appointment:manage'), validate({ params: params('appointmentId'), body: v.declineBody }), c.decline);
  r.post('/consultations/:appointmentId/end', ...guard, requirePermission('appointment:manage'), validate({ params: params('appointmentId'), body: v.empty }), c.end);

  // room (participants only)
  r.get('/consultations/:appointmentId', ...guard, validate({ params: params('appointmentId') }), c.room);
  r.get('/consultations/:appointmentId/rtc-config', ...guard, validate({ params: params('appointmentId') }), c.rtcConfig);
  r.get('/consultations/:appointmentId/messages', ...guard, validate({ params: params('appointmentId'), query: v.messagesQuery }), c.messages);
  r.post('/consultations/:appointmentId/attachments', ...guard, aiLimiter(), validate({ params: params('appointmentId'), body: v.attachmentBody }), c.shareFile);
  r.get('/consultations/:appointmentId/attachments/:messageId', ...guard, validate({ params: params('appointmentId', 'messageId') }), c.downloadFile);
  return r;
}
