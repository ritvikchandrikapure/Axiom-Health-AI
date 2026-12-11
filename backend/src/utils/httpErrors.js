export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = status < 500;
  }
}
export const badRequest = (message = 'Invalid request', details, code = 'BAD_REQUEST') => new AppError(400, code, message, details);
export const unauthorized = (message = 'Authentication required', code = 'UNAUTHENTICATED') => new AppError(401, code, message);
export const forbidden = (message = 'You do not have permission to do this', code = 'FORBIDDEN', details) => new AppError(403, code, message, details);
export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') => new AppError(404, code, message);
export const conflict = (message = 'Conflict', code = 'CONFLICT', details) => new AppError(409, code, message, details);
export const locked = (message = 'Account temporarily locked', code = 'ACCOUNT_LOCKED') => new AppError(423, code, message);
export const tooMany = (message = 'Too many requests', code = 'RATE_LIMITED') => new AppError(429, code, message);

/** A query reached the database layer without a tenant filter. This is a programming error: never expose details. */
export class TenantIsolationError extends AppError {
  constructor(detail) {
    super(500, 'TENANT_SCOPE_VIOLATION', 'Internal error');
    this.name = 'TenantIsolationError';
    this.internalDetail = detail;
    this.expose = false;
  }
}
