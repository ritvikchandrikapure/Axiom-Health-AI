import { Router } from 'express';
import * as c from '../controllers/patient.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission, requireTenant } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import * as v from '../validators/patient.js';

export function patientRoutes() {
  const r = Router();
  const guard = [authenticate, requireTenant];
  // "me" routes are declared before "/:patientId" so they are never parsed as an id
  r.get('/patients/me', ...guard, requirePermission('self:profile:read'), c.getMe);
  r.patch('/patients/me', ...guard, requirePermission('self:profile:update'), validate({ body: v.updateOwnProfile }), c.updateMe);

  r.get('/patients', ...guard, requirePermission('patient:read'), validate({ query: v.patientQuery }), c.list);
  r.post('/patients', ...guard, requirePermission('patient:create'), validate({ body: v.createPatient }), c.create);
  r.get('/patients/:patientId', ...guard, requirePermission('patient:read'), validate({ params: idParam('patientId') }), c.get);
  r.patch('/patients/:patientId', ...guard, requirePermission('patient:update'), validate({ params: idParam('patientId'), body: v.updatePatient }), c.update);
  return r;
}
