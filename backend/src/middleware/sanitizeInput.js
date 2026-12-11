import { assertSafeJson, assertSafeQuery } from '../utils/requestSecurity.js';

/** Fail closed; don't mutate req.query (a getter in newer Express versions). */
export function sanitizeRequest(req, _res, next) {
  try {
    assertSafeQuery(req.originalUrl || req.url || '');
    assertSafeJson(req.query);
    assertSafeJson(req.body);
    return next();
  } catch (error) {
    return next(error);
  }
}
