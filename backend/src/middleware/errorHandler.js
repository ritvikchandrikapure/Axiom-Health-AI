import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError, TenantIsolationError } from '../utils/httpErrors.js';

export const notFoundHandler = (req, _res, next) => next(new AppError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.path} not found`));

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong. Please try again.';
  let details;

  if (err instanceof TenantIsolationError) {
    logger.error('tenant_isolation_violation', { requestId: req.id, detail: err.internalDetail, path: req.path, userId: req.auth?.userId });
  } else if (err instanceof AppError) {
    ({ status, code, message, details } = err);
    if (status >= 500) logger.error('app_error', { requestId: req.id, code, error: err.message });
  } else if (err instanceof ZodError) {
    status = 400; code = 'VALIDATION_ERROR'; message = 'Please correct the highlighted fields';
    details = err.issues.map((i) => ({ location: 'body', field: i.path.join('.'), message: i.message }));
  } else if (err?.type === 'entity.parse.failed') {
    status = 400; code = 'INVALID_JSON'; message = 'Request body is not valid JSON';
  } else if (err?.type === 'entity.too.large') {
    status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'Request body is too large';
  } else if (err?.code === 11000) {
    status = 409; code = 'DUPLICATE'; message = 'A record with these details already exists';
  } else if (err?.name === 'ValidationError') {
    status = 400; code = 'VALIDATION_ERROR'; message = 'Please correct the highlighted fields';
    details = Object.values(err.errors || {}).map((e) => ({ location: 'body', field: e.path, message: e.message }));
  } else if (err?.name === 'CastError') {
    status = 400; code = 'INVALID_ID'; message = 'Invalid identifier';
  } else if (err?.message === 'CORS_ORIGIN_NOT_ALLOWED') {
    status = 403; code = 'CORS_FORBIDDEN'; message = 'Origin not allowed';
  } else {
    logger.error('unhandled_error', { requestId: req.id, error: err?.message, stack: err?.stack });
  }

  if (status >= 500 && process.env.NODE_ENV === 'production') { message = 'Something went wrong. Please try again.'; details = undefined; }
  if (res.headersSent) return _next(err);
  res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}), requestId: req.id } });
}
