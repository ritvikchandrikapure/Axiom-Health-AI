import rateLimit from 'express-rate-limit';
import { getEnv } from '../config/env.js';

const handler = (_req, res) => res.status(429).json({
  success: false,
  error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes and try again.' },
});

/** Stricter limiter for credential endpoints. Move the store to Redis when running >1 instance (Phase 12). */
export const authLimiter = () => rateLimit({
  windowMs: 15 * 60 * 1000, limit: getEnv().RATE_LIMIT_AUTH_MAX, standardHeaders: 'draft-7', legacyHeaders: false, handler,
});

/** AI calls cost money and time: tighter than the general API limit. */
export const aiLimiter = () => rateLimit({
  windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, handler,
});

export const apiLimiter = () => rateLimit({
  windowMs: 60 * 1000, limit: getEnv().RATE_LIMIT_API_MAX, standardHeaders: 'draft-7', legacyHeaders: false, handler,
});
