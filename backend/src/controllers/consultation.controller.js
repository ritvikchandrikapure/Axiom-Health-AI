import { callerContext } from '../middleware/requestContext.js';
import * as appts from '../services/appointment.service.js';
import * as consult from '../services/consultation.service.js';
import { asyncHandler, ok } from '../utils/http.js';

const ctx = callerContext;
const V = (req) => req.validated;

// patient: payment
export const myPayment = asyncHandler(async (req, res) => ok(res, await appts.paymentMine(req.auth, V(req).params.appointmentId)));
export const payMine = asyncHandler(async (req, res) => ok(res, await appts.payMine(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));

export const collect = asyncHandler(async (req, res) => ok(res, await appts.collectPayment(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));

// doctor: requests
export const listRequests = asyncHandler(async (req, res) => { const { items, meta } = await consult.listRequests(req.auth, V(req).query); ok(res, items, meta); });
export const accept = asyncHandler(async (req, res) => ok(res, await consult.acceptRequest(req.auth, V(req).params.appointmentId, ctx(req))));
export const decline = asyncHandler(async (req, res) => ok(res, await consult.declineRequest(req.auth, V(req).params.appointmentId, V(req).body, ctx(req))));
export const end = asyncHandler(async (req, res) => ok(res, await consult.endConsultation(req.auth, V(req).params.appointmentId, ctx(req))));

// history
export const history = asyncHandler(async (req, res) => { const { items, meta } = await consult.listHistory(req.auth, V(req).query); ok(res, items, meta); });

// room
export const room = asyncHandler(async (req, res) => ok(res, await consult.roomInfo(req.auth, V(req).params.appointmentId)));
export const rtcConfig = asyncHandler(async (req, res) => ok(res, await consult.rtcConfig(req.auth, V(req).params.appointmentId)));
export const messages = asyncHandler(async (req, res) => {
  const { items, hasMore } = await consult.listMessages(req.auth, V(req).params.appointmentId, V(req).query, ctx(req));
  ok(res, items, { hasMore });
});
export const shareFile = asyncHandler(async (req, res) => ok(res, await consult.shareFile(req.auth, V(req).params.appointmentId, V(req).body, ctx(req)), undefined, 201));
export const downloadFile = asyncHandler(async (req, res) => {
  const { appointmentId, messageId } = V(req).params;
  const { buffer, contentType, fileName } = await consult.downloadFile(req.auth, appointmentId, messageId, ctx(req));
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
});
