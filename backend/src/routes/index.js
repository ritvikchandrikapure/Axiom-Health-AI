import { patientHistoryRoutes } from './patientHistory.routes.js';
import mongoose from 'mongoose';
import { Router } from 'express';
import { apiLimiter } from '../middleware/rateLimiters.js';
import { auditRoutes, platformRoutes } from './audit.routes.js';
import { authRoutes } from './auth.routes.js';
import { organizationRoutes } from './organization.routes.js';
import { patientRoutes } from './patient.routes.js';
import { careRoutes } from './care.routes.js';
import { agentRoutes } from './agent.routes.js';
import { aiRoutes } from './ai.routes.js';
import { consultationRoutes } from './consultation.routes.js';

import { administrationRoutes } from './administration.routes.js';
import { notificationRoutes } from './notification.routes.js';
import { familySafetyRoutes } from './familySafety.routes.js';
import { preventiveRoutes } from './preventive.routes.js';
import { connectedRoutes } from './connected.routes.js';
import { emergencyRoutes } from './emergency.routes.js';
import { sosRoutes } from './sos.routes.js';
import { journeyRoutes } from './journey.routes.js';

import { transportRoutes } from './transport.routes.js';

export function apiRouter() {
  const r = Router();
  r.get('/health', (_req, res) => res.json({ status: 'ok', service: 'axiom-healthai-api' }));
  let lastProbe = { at: 0, ready: false };
  let probing;
  async function probe() {
    if (mongoose.connection.readyState !== 1) return false;
    if (Date.now() - lastProbe.at < 1000) return lastProbe.ready;
    if (!probing) {
      probing = (async () => {
        let timer;
        let ready = false;
        try {
          await Promise.race([mongoose.connection.db.command({ ping: 1 }, { maxTimeMS: 1500 }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('readiness timeout')), 2000); })]);
          ready = true;
        } catch { /* do not expose database errors */ } finally { clearTimeout(timer); }
        lastProbe = { at: Date.now(), ready };
        return ready;
      })().finally(() => { probing = undefined; });
    }
    return probing;
  }
  r.get('/health/ready', async (_req, res) => {
    const ready = await probe();
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable', database: ready ? 'connected' : 'disconnected' });
  });
  r.use(apiLimiter());
  r.use('/auth', authRoutes());
  r.use(organizationRoutes());
  r.use(patientRoutes());
  r.use(careRoutes());
  r.use(patientHistoryRoutes());
  r.use(journeyRoutes());
  r.use(emergencyRoutes());
  r.use(sosRoutes());
  r.use(transportRoutes());
  r.use(connectedRoutes());
  r.use(preventiveRoutes());
  r.use(familySafetyRoutes());
  r.use(notificationRoutes());
  r.use(administrationRoutes());
  r.use(consultationRoutes());
  r.use(agentRoutes());
  r.use(aiRoutes());
  r.use(auditRoutes());
  r.use(platformRoutes());
  return r;
}
