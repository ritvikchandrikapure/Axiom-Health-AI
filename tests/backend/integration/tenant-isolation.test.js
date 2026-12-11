import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';

let ctx; let A; let B; let adminA; let adminB; let patientB; let patientA; let superAdmin;
const tokens = {};

before(async () => {
  ctx = await startTestApp();
  const { models } = ctx;
  A = await makeOrg(models, 'Hospital Alpha');
  B = await makeOrg(models, 'Hospital Beta');
  adminA = await makeUser(models, { org: A, email: 'admin@alpha.test', roleKey: 'org_admin' });
  adminB = await makeUser(models, { org: B, email: 'admin@beta.test', roleKey: 'org_admin' });
  superAdmin = await makeUser(models, { email: 'root@platform.test', roleKey: null, platformRole: 'super_admin' });
  patientA = await makePatient(models, A, 'Alice', 'Alpha');
  patientB = await makePatient(models, B, 'Bob', 'Beta');
  tokens.a = (await loginAs('admin@alpha.test')).token;
  tokens.b = (await loginAs('admin@beta.test')).token;
  tokens.root = (await loginAs('root@platform.test')).token;
});
after(() => stopTestApp(ctx.db));

test('listing patients returns only the caller organization', async () => {
  const res = await api().get('/api/v1/patients').set(bearer(tokens.a));
  assert.equal(res.status, 200);
  const names = res.body.data.map((p) => p.lastName);
  assert.deepEqual(names, ['Alpha']);
});

test('reading another organization patient by id is 404, not 403 (no existence leak)', async () => {
  const res = await api().get(`/api/v1/patients/${patientB._id}`).set(bearer(tokens.a));
  assert.equal(res.status, 404);
});

test('updating another organization patient is impossible and leaves the record untouched', async () => {
  const res = await api().patch(`/api/v1/patients/${patientB._id}`).set(bearer(tokens.a)).send({ firstName: 'Hacked' });
  assert.equal(res.status, 404);
  const fresh = await ctx.models.Patient.findOne({ _id: patientB._id, organizationId: B._id });
  assert.equal(fresh.firstName, 'Bob');
});

test('a forged organizationId in a create body is rejected (strict schema)', async () => {
  const res = await api().post('/api/v1/patients').set(bearer(tokens.a))
    .send({ firstName: 'Eve', lastName: 'Evil', dateOfBirth: '1991-02-03', organizationId: String(B._id) });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.equal(await ctx.models.Patient.countDocuments({ organizationId: B._id, lastName: 'Evil' }), 0);
});

test('patients created by Org A are stored under Org A even if the client tries query/header tricks', async () => {
  const res = await api().post('/api/v1/patients?organizationId=' + B._id).set({ ...bearer(tokens.a), 'X-Organization-Id': String(B._id) })
    .send({ firstName: 'Carol', lastName: 'Created', dateOfBirth: '1985-05-05' });
  assert.equal(res.status, 201);
  const row = await ctx.models.Patient.findOne({ organizationId: A._id, lastName: 'Created' });
  assert.ok(row, 'stored under A');
  assert.equal(await ctx.models.Patient.countDocuments({ organizationId: B._id, lastName: 'Created' }), 0);
});

test('NoSQL operator injection in search/query cannot widen the tenant scope', async () => {
  const res = await api().get('/api/v1/patients').query({ search: { $ne: '' } }).set(bearer(tokens.a));
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'UNSAFE_INPUT');
});

test('members of another organization cannot be modified', async () => {
  const res = await api().patch(`/api/v1/organization/members/${adminB.membership._id}`).set(bearer(tokens.a)).send({ status: 'suspended' });
  assert.equal(res.status, 404);
});

test('audit log views are tenant scoped', async () => {
  const a = await api().get('/api/v1/audit-logs').set(bearer(tokens.a));
  const b = await api().get('/api/v1/audit-logs').set(bearer(tokens.b));
  assert.equal(a.status, 200);
  assert.ok(a.body.data.every((l) => String(l.organizationId) === String(A._id)));
  assert.ok(b.body.data.every((l) => String(l.organizationId) === String(B._id)));
});

test('a token whose oid points at an organization the user does not belong to is refused', async () => {
  const { getTokens } = await import('../../../backend/src/services/tokenService.js');
  const sessionRow = await ctx.models.Session.findOne({ userId: adminA.user._id });
  const forged = getTokens().sign({
    sub: String(adminA.user._id), sid: String(sessionRow._id), ver: 0, oid: String(B._id), mid: String(adminB.membership._id),
  }, { use: 'access', ttlSeconds: 600 });
  const res = await api().get('/api/v1/patients').set(bearer(forged));
  assert.ok([401, 403].includes(res.status), `expected refusal, got ${res.status}`);
  assert.notEqual(res.status, 200);
});

test('tokens signed with the wrong secret are refused', async () => {
  const { createTokenService } = await import('../../../backend/src/utils/tokens.js');
  const evil = createTokenService({ secret: 'e'.repeat(48) }).sign({ sub: String(adminA.user._id), sid: 'a'.repeat(24), ver: 0 }, { use: 'access', ttlSeconds: 600 });
  const res = await api().get('/api/v1/auth/me').set(bearer(evil));
  assert.equal(res.status, 401);
});

test('Mongoose backstop: queries without a concrete organizationId throw', async () => {
  const { Patient } = ctx.models;
  await assert.rejects(() => Patient.find({}), /Internal error|TenantIsolation/);
  await assert.rejects(() => Patient.find({ organizationId: { $ne: A._id } }));
  await assert.rejects(() => Patient.countDocuments({}));
  await assert.rejects(() => Patient.updateMany({}, { $set: { firstName: 'x' } }));
  await assert.rejects(() => Patient.deleteMany({}));
  await assert.rejects(() => Patient.aggregate([{ $group: { _id: null, n: { $sum: 1 } } }]));
  const ok = await Patient.find({ organizationId: A._id });
  assert.ok(ok.length >= 1);
});

test('organizationId is immutable: a document cannot be moved to another tenant', async () => {
  const p = await ctx.models.Patient.findOne({ _id: patientA._id, organizationId: A._id });
  p.organizationId = B._id;
  await p.save();
  const fresh = await ctx.models.Patient.findOne({ _id: patientA._id, organizationId: A._id });
  assert.ok(fresh, 'still in Org A');
});

test('Super Admin has no tenant context: patient data endpoints are refused', async () => {
  for (const path of ['/api/v1/patients', `/api/v1/patients/${patientA._id}`, '/api/v1/organization/members', '/api/v1/audit-logs']) {
    const res = await api().get(path).set(bearer(tokens.root));
    assert.equal(res.status, 403, path);
  }
});

test('Super Admin sees platform data but never PHI-access audit events', async () => {
  await api().get(`/api/v1/patients/${patientA._id}`).set(bearer(tokens.a)); // generates a phi audit event
  const res = await api().get('/api/v1/platform/audit-logs').set(bearer(tokens.root));
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every((l) => l.category !== 'phi'));
  const stats = await api().get('/api/v1/platform/stats').set(bearer(tokens.root));
  assert.equal(stats.status, 200);
  assert.ok(!JSON.stringify(stats.body).includes('Alice'));
});

test('tenant admins cannot reach platform endpoints', async () => {
  for (const path of ['/api/v1/platform/stats', '/api/v1/platform/organizations', '/api/v1/platform/audit-logs']) {
    const res = await api().get(path).set(bearer(tokens.a));
    assert.equal(res.status, 403, path);
  }
  const res = await api().patch(`/api/v1/platform/organizations/${B._id}/status`).set(bearer(tokens.a)).send({ status: 'suspended', reason: 'attack' });
  assert.equal(res.status, 403);
});

test('suspending an organization blocks its users immediately', async () => {
  const res = await api().patch(`/api/v1/platform/organizations/${B._id}/status`).set(bearer(tokens.root)).send({ status: 'suspended', reason: 'Test suspension' });
  assert.equal(res.status, 200);
  const blocked = await api().get('/api/v1/patients').set(bearer(tokens.b));
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'ORGANIZATION_SUSPENDED');
  const stillFine = await api().get('/api/v1/patients').set(bearer(tokens.a));
  assert.equal(stillFine.status, 200);
  await api().patch(`/api/v1/platform/organizations/${B._id}/status`).set(bearer(tokens.root)).send({ status: 'active' });
});

test('audit logs are append-only', async () => {
  const { AuditLog } = ctx.models;
  const any = await AuditLog.findOne({ organizationId: A._id });
  await assert.rejects(() => AuditLog.updateOne({ _id: any._id, organizationId: A._id }, { $set: { action: 'tampered' } }));
  await assert.rejects(() => AuditLog.deleteOne({ _id: any._id, organizationId: A._id }));
  any.action = 'tampered';
  await assert.rejects(() => any.save());
});

test('MRNs are unique per organization under concurrent creation', async () => {
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    api().post('/api/v1/patients').set(bearer(tokens.a)).send({ firstName: `Con${i}`, lastName: 'Current', dateOfBirth: '1980-01-01' })));
  assert.ok(results.every((r) => r.status === 201));
  const mrns = results.map((r) => r.body.data.mrn);
  assert.equal(new Set(mrns).size, mrns.length);
});

// Phase 19: real HTTP regression cases, run with an isolated replica set.
test('malicious body and repeated query parameters fail closed', async () => {
  const login = await api().post('/api/v1/auth/login').send({email: {$ne: null}, password: 'test'});
  assert.equal(login.status, 400); assert.equal(login.body.error.code, 'UNSAFE_INPUT');
  const duplicate = await api().get('/api/v1/patients?limit=1&limit=2').set(bearer(tokens.a));
  assert.equal(duplicate.status, 400); assert.equal(duplicate.body.error.code, 'UNSAFE_INPUT');
  await assert.rejects(() => ctx.models.Patient.aggregate([{$match:{organizationId:A._id}},{$unionWith:'patients'}]), {code:'TENANT_SCOPE_VIOLATION'});
});
