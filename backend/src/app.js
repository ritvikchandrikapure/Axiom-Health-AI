import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { sanitizeRequest } from './middleware/sanitizeInput.js';
import { applyPrivateHeaders } from './utils/productionRules.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const env = getEnv();
  const app = express();
  app.disable('x-powered-by');
  // API query schemas accept scalar fields only; do not construct nested objects from URL keys.
  app.set('query parser', 'simple');
  const proxy = env.TRUST_PROXY;
  app.set('trust proxy', proxy === 'true' ? 1 : proxy === 'false' ? false : Number.isNaN(Number(proxy)) ? proxy : Number(proxy));

  app.use(requestContext);
  app.use((_req, res, next) => { applyPrivateHeaders(res); next(); });
  app.use(helmet());
  app.use(cors({
    origin(origin, cb) {
      if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('CORS_ORIGIN_NOT_ALLOWED'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Axiom-Client', 'X-Request-Id'],
    maxAge: 600,
  }));
  // Document uploads travel as base64 JSON: allow a larger body on that ONE route only (base64 is ~4/3 of the file size).
  app.post('/api/v1/journey/me/documents', express.json({ limit: `${Math.ceil(env.AI_MAX_DOCUMENT_MB * 1.4) + 1}mb` }));
  app.use('/api/v1/documents', express.json({ limit: `${Math.ceil(env.AI_MAX_DOCUMENT_MB * 1.4) + 1}mb` }));
  // Reports shared inside a consultation use the same base64 transport, again on that ONE route pattern only.
  app.post(/^\/api\/v1\/consultations\/[a-f0-9]{24}\/attachments$/i, express.json({ limit: `${Math.ceil(env.AI_MAX_DOCUMENT_MB * 1.4) + 1}mb` }));
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);

  app.use('/api/v1', apiRouter());
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
