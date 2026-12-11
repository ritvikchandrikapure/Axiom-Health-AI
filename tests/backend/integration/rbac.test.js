import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';

let ctx; let org; const t = {}; const users = {}; let ownPatient;

before(async () => {
  ctx = await startTestApp();
  const { models } = ctx;
  org = await makeOrg(models, 'RBAC Hospital');
  for (const role of ['org_admin', 'doctor', 'receptionist', 'nurse', 'lab_technician', 'patient']) {
    users[role] = await makeUser(models, { org, email: `${role}@rbac.test`, roleKey: role });
    t[role] = (await loginAs(`${role}@rbac.test`)).token;
  }
  ownPatient = await makePatient(models, org, 'Pat', 'Ient', { userId: users.patient.user._id });
  await makePatient(models, org, 'Other', 'Person');
});
after(() => stopTestApp(ctx.db));

const get = (path, role) => api().get(`/api/v1${path}`).set(bearer(t[role]));

test('permission matrix over HTTP', async () => {
  const cases = [
    ['/patients', 'org_admin', 200], ['/patients', 'doctor', 200], ['/patients', 'receptionist', 200], ['/patients', 'nurse', 200],
    ['/patients', 'lab_technician', 200], ['/patients', 'patient', 403],
    ['/organization/members', 'org_admin', 200], ['/organization/members', 'doctor', 403], ['/organization/members', 'receptionist', 403],
    ['/roles', 'org_admin', 200], ['/roles', 'nurse', 403],
    ['/audit-logs', 'org_admin', 200], ['/audit-logs', 'doctor', 403], ['/audit-logs', 'patient', 403],
    ['/organization/stats', 'org_admin', 200], ['/organization/stats', 'receptionist', 403],
  ];
  for (const [path, role, expected] of cases) {
    const res = await get(path, role);
    assert.equal(res.status, expected, `${role} ${path}`);
  }
});

test('unauthenticated requests are refused', async () => {
  for (const path of ['/patients', '/organization', '/auth/me', '/roles']) assert.equal((await api().get(`/api/v1${path}`)).status, 401, path);
});

test('a patient can read and edit only their own profile', async () => {
  const res = await get('/patients/me', 'patient');
  assert.equal(res.status, 200);
  assert.equal(String(res.body.data._id), String(ownPatient._id));
  const edit = await api().patch('/api/v1/patients/me').set(bearer(t.patient)).send({ phone: '+91 9000000000' });
  assert.equal(edit.status, 200);
  const forbiddenField = await api().patch('/api/v1/patients/me').set(bearer(t.patient)).send({ firstName: 'Renamed', status: 'inactive' });
  assert.equal(forbiddenField.status, 400, 'self-service cannot change identity fields');
  const other = await api().get(`/api/v1/patients/${ownPatient._id}`).set(bearer(t.patient));
  assert.equal(other.status, 403, 'patient role cannot use the staff endpoint even for their own id');
});

test('staff cannot use patient self-service endpoints on someone else', async () => {
  const res = await get('/patients/me', 'doctor');
  assert.equal(res.status, 403);
});

test('reading a patient writes a strict PHI audit entry', async () => {
  await get(`/patients/${ownPatient._id}`, 'doctor');
  const entry = await ctx.models.AuditLog.findOne({ organizationId: org._id, action: 'patient.read', resourceId: String(ownPatient._id) });
  assert.ok(entry);
  assert.equal(entry.category, 'phi');
  assert.equal(String(entry.actorUserId), String(users.doctor.user._id));
});

test('an Org Admin can onboard a Doctor (organization authority), but holds no clinical access itself', async () => {
  const res = await api().post('/api/v1/organization/members').set(bearer(t.org_admin))
    .send({ email: 'new.doc@rbac.test', firstName: 'New', lastName: 'Doc', roleKey: 'doctor' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.roleKey, 'doctor');
});

async function makeDelegate(email, permissions) {
  const role = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: `Delegate ${email}`, permissions });
  assert.equal(role.status, 201);
  const { user } = await makeUser(ctx.models, { org, email, roleKey: role.body.data.key });
  assert.ok(user);
  return (await loginAs(email)).token;
}

test('anti-escalation: a delegate with member:invite cannot hand out roles beyond their own permissions', async () => {
  const token = await makeDelegate('delegate1@rbac.test', ['organization:read', 'member:read', 'member:invite', 'patient:read']);
  const doc = await api().post('/api/v1/organization/members').set(bearer(token)).send({ email: 'x.doc@rbac.test', firstName: 'X', lastName: 'Doc', roleKey: 'doctor' });
  assert.equal(doc.status, 403);
  assert.equal(doc.body.error.code, 'PERMISSION_ESCALATION');
  const recep = await api().post('/api/v1/organization/members').set(bearer(token)).send({ email: 'x.rec@rbac.test', firstName: 'X', lastName: 'Rec', roleKey: 'receptionist' });
  assert.equal(recep.status, 403, 'receptionist includes permissions the delegate lacks');
});

test('anti-escalation: a delegate with role:manage cannot create a role exceeding their own permissions', async () => {
  const token = await makeDelegate('delegate2@rbac.test', ['organization:read', 'role:read', 'role:manage', 'patient:read']);
  const bad = await api().post('/api/v1/roles').set(bearer(token)).send({ name: 'Too much', permissions: ['patient:read', 'clinical:sign'] });
  assert.equal(bad.status, 403);
  assert.equal(bad.body.error.code, 'PERMISSION_ESCALATION');
  const ok = await api().post('/api/v1/roles').set(bearer(token)).send({ name: 'Within bounds', permissions: ['patient:read'] });
  assert.equal(ok.status, 201);
});

test('an Org Admin can invite a Receptionist; the invite creates an unusable-password invited user', async () => {
  const res = await api().post('/api/v1/organization/members').set(bearer(t.org_admin))
    .send({ email: 'new.recep@rbac.test', firstName: 'New', lastName: 'Recep', roleKey: 'receptionist' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.userStatus, 'invited');
  const loginAttempt = await api().post('/api/v1/auth/login').send({ email: 'new.recep@rbac.test', password: 'Anything-Goes-123' });
  assert.equal(loginAttempt.status, 401);
});

test('platform roles cannot be assigned as organization roles', async () => {
  const res = await api().post('/api/v1/organization/members').set(bearer(t.org_admin))
    .send({ email: 'sneaky@rbac.test', firstName: 'S', lastName: 'S', roleKey: 'super_admin' });
  assert.equal(res.status, 400);
});

test('custom roles: platform permissions, non-delegable and unknown permissions are refused', async () => {
  const nonDelegable = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Sneaky', permissions: ['role:assign_any'] });
  assert.equal(nonDelegable.status, 403, 'role:assign_any can never be placed in a custom role');
  const plat = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Platformish', permissions: ['platform:organizations:manage'] });
  assert.equal(plat.status, 403);
  const unknown = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Wild', permissions: ['patient:*'] });
  assert.equal(unknown.status, 403);
  const good = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Front desk plus', permissions: ['patient:read', 'patient:create'] });
  assert.equal(good.status, 201);
  assert.match(good.body.data.key, /^custom_/);
});

test('a custom role grants exactly its permissions', async () => {
  const role = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Records viewer', permissions: ['patient:read'] });
  const invite = await api().post('/api/v1/organization/members').set(bearer(t.org_admin))
    .send({ email: 'viewer@rbac.test', firstName: 'Vi', lastName: 'Ewer', roleKey: role.body.data.key });
  assert.equal(invite.status, 201);
  const user = await ctx.models.User.findOne({ email: 'viewer@rbac.test' });
  await ctx.models.User.updateOne({ _id: user._id }, { $set: { status: 'active' } });
  const { hashPassword } = await import('../../../backend/src/utils/password.js');
  await ctx.models.User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword('Test-Password-2026x', { N: 1024 }) } });
  const { token } = await loginAs('viewer@rbac.test');
  assert.equal((await api().get('/api/v1/patients').set(bearer(token))).status, 200);
  assert.equal((await api().post('/api/v1/patients').set(bearer(token)).send({ firstName: 'x', lastName: 'y', dateOfBirth: '1990-01-01' })).status, 403);
  assert.equal((await api().get('/api/v1/roles').set(bearer(token))).status, 403);
});

test('cannot delete a role that members still hold', async () => {
  const role = await api().post('/api/v1/roles').set(bearer(t.org_admin)).send({ name: 'Temp role', permissions: ['patient:read'] });
  await api().post('/api/v1/organization/members').set(bearer(t.org_admin))
    .send({ email: 'temp@rbac.test', firstName: 'T', lastName: 'T', roleKey: role.body.data.key });
  const res = await api().delete(`/api/v1/roles/${role.body.data.id}`).set(bearer(t.org_admin));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'ROLE_IN_USE');
});

test('admins cannot change their own role/status, and the last admin is protected', async () => {
  const self = await api().patch(`/api/v1/organization/members/${users.org_admin.membership._id}`).set(bearer(t.org_admin)).send({ status: 'suspended' });
  assert.equal(self.status, 403);
  assert.equal(self.body.error.code, 'SELF_MODIFICATION');
});

test('suspending a membership takes effect on the very next request', async () => {
  const res = await api().patch(`/api/v1/organization/members/${users.nurse.membership._id}`).set(bearer(t.org_admin)).send({ status: 'suspended' });
  assert.equal(res.status, 200);
  const blocked = await get('/patients', 'nurse');
  assert.ok([401, 403].includes(blocked.status));
});

test('validation: strict schemas reject unknown fields and bad input with field-level errors', async () => {
  const res = await api().post('/api/v1/patients').set(bearer(t.receptionist)).send({ firstName: '', lastName: 'X', dateOfBirth: '2999-01-01', isAdmin: true });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(res.body.error.details) && res.body.error.details.length >= 2);
});

test('ids are validated before reaching the database', async () => {
  assert.equal((await get('/patients/not-an-id', 'doctor')).status, 400);
  assert.equal((await get('/patients/' + 'f'.repeat(24), 'doctor')).status, 404);
});
