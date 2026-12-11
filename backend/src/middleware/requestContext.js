import { randomUUID } from 'node:crypto';
import { logger } from '../config/logger.js';

const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = process.env.NODE_ENV !== 'production' && incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    logger.info('http_request', {
      requestId: req.id, method: req.method, path: req.originalUrl.split('?')[0],
      status: res.statusCode, ms: Math.round(ms), userId: req.auth?.userId, organizationId: req.auth?.organizationId,
    });
  });
  next();
}

/** Normalised caller context used by services (audit, sessions, alerts). */
export const callerContext = (req) => ({
  ip: req.ip,
  userAgent: req.get('user-agent') || '',
  requestId: req.id,
});
