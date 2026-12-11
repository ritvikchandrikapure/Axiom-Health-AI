import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';

let ctx;
let org;
let admin;
let doctor;
let patient;
let patientRecord;
let doctorUserId;

before(async () => {
  ctx = await startTestApp({ aiProvider: 'mock' });
  org = await makeOrg(ctx.models, 'AI Integration Clinic');
  const adminUser = await makeUser(ctx.models, { org, email: 'admin@ai-integration.test', roleKey: 'org_admin' });
  const doctorUser = await makeUser(ctx.models, { org, email: 'doctor@ai-integration.test', roleKey: 'doctor' });
  doctorUserId = doctorUser.user._id;
  const patientUser = await makeUser(ctx.models, { org, email: 'patient@ai-integration.test', roleKey: 'patient' });
  patientRecord = await makePatient(ctx.models, org, 'Demo', 'Patient', { userId: patientUser.user._id, email: patientUser.user.email });
  admin = (await loginAs(adminUser.user.email)).token;
  doctor = (await loginAs(doctorUser.user.email)).token;
  patient = (await loginAs(patientUser.user.email)).token;
});

after(async () => {
  if (ctx) await stopTestApp(ctx.db);
});

test('AI is gated, emergency replies bypass the provider gate, and organization admins control availability', async () => {
  const status = await api().get('/api/v1/ai/status').set(bearer(patient));
  assert.equal(status.status, 200);
  assert.equal(status.body.data.enabled, false);
  assert.equal(status.body.data.orgEnabled, false);
  assert.equal(status.body.data.demoProvider, true);

  const blocked = await api().post('/api/v1/ai/chat').set(bearer(patient)).send({ message: 'Tell me general tips for a cold' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'AI_DISABLED');

  const emergency = await api().post('/api/v1/ai/chat').set(bearer(patient)).send({ message: 'mujhe seene mein dard ho raha hai' });
  assert.equal(emergency.status, 200);
  assert.equal(emergency.body.data.reply.flags.emergency, true);
  assert.match(emergency.body.data.reply.content, /112|108/);

  const saved = await api().put('/api/v1/ai/settings').set(bearer(admin)).send({ enabled: true });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.enabled, true);

  const preflight = await api().options('/api/v1/ai/settings')
    .set('Origin', 'http://localhost:5173')
    .set('Access-Control-Request-Method', 'PUT');
  assert.match(preflight.headers['access-control-allow-methods'], /PUT/);
});

test('patient and clinician assistant workflows are private and metered; report files remain available', async () => {
  await api().put('/api/v1/ai/settings').set(bearer(admin)).send({ enabled: true });

  const patientChat = await api().post('/api/v1/ai/chat').set(bearer(patient)).send({ message: 'What questions should I ask my doctor about a cough?' });
  assert.equal(patientChat.status, 200);
  assert.match(patientChat.body.data.reply.content, /\[mock AI\]/);
  const conversationId = patientChat.body.data.conversationId;
  const patientMessages = await api().get(`/api/v1/ai/conversations/${conversationId}/messages`).set(bearer(patient));
  assert.equal(patientMessages.status, 200);
  assert.equal(patientMessages.body.data.length, 2);

  const doctorChat = await api().post('/api/v1/ai/chat').set(bearer(doctor)).send({ message: 'What should I consider when assessing a persistent cough?' });
  assert.equal(doctorChat.status, 200);
  assert.match(doctorChat.body.data.reply.content, /\[mock AI\]/);

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR-demo')]);
  const uploaded = await api().post('/api/v1/documents').set(bearer(doctor)).send({
    patientId: String(patientRecord._id), fileName: 'report.png', contentBase64: png.toString('base64'),
  });
  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  const documents = await api().get(`/api/v1/patients/${patientRecord._id}/documents`).set(bearer(doctor));
  assert.equal(documents.status, 200);
  assert.equal(documents.body.data.length, 1);
  assert.equal(documents.body.data[0].status, 'uploaded');
  const download = await api().get(`/api/v1/documents/${uploaded.body.data.id}/download`).set(bearer(doctor));
  assert.equal(download.status, 200);
  assert.equal(download.headers['content-type'], 'image/png');

  const usage = await api().get('/api/v1/ai/usage?days=30').set(bearer(admin));
  assert.equal(usage.status, 200);
  assert.ok(usage.body.data.totals.requests >= 2);
  assert.ok(usage.body.data.totals.tokens > 0);

  const platformUser = await makeUser(ctx.models, { email: 'ops@ai-integration.test', roleKey: null, platformRole: 'ai_ops_admin' });
  const ops = (await loginAs(platformUser.user.email)).token;
  const platformUsage = await api().get('/api/v1/platform/ai-usage?days=30').set(bearer(ops));
  assert.equal(platformUsage.status, 200);
  assert.ok(platformUsage.body.data.organizations.some((item) => item.organizationId === String(org._id)));
});

test('review queue and dependent AI endpoints are no longer exposed', async () => {
  const patientId = String(patientRecord._id);
  const draftId = patientId;
  const requests = [
    api().post('/api/v1/ai/summary').set(bearer(doctor)).send({ patientId }),
    api().post('/api/v1/ai/note-draft').set(bearer(doctor)).send({ patientId, text: 'Cough for three days.' }),
    api().get('/api/v1/ai/drafts').set(bearer(doctor)),
    api().post(`/api/v1/ai/drafts/${draftId}/review`).set(bearer(doctor)).send({ decision: 'approved', confirm: true }),
    api().post(`/api/v1/documents/${draftId}/extract`).set(bearer(doctor)).send({}),
  ];
  const responses = await Promise.all(requests);
  for (const response of responses) assert.equal(response.status, 404);
});

test('patients cannot open another user’s private AI conversation', async () => {
  const conversation = await api().get('/api/v1/ai/conversations').set(bearer(patient));
  const conversationId = conversation.body.data[0]?.id;
  assert.ok(conversationId);

  const otherUser = await makeUser(ctx.models, { org, email: 'other-patient@ai-integration.test', roleKey: 'patient' });
  const otherToken = (await loginAs(otherUser.user.email)).token;
  const denied = await api().get(`/api/v1/ai/conversations/${conversationId}/messages`).set(bearer(otherToken));
  assert.equal(denied.status, 404);
});

test('patient assistant answers doctor-hours questions from the clinic schedule, not the model', async () => {
  await ctx.models.Organization.updateOne({ _id: org._id }, { $set: { 'settings.ai.enabled': true } });
  await ctx.models.DoctorProfile.create({
    organizationId: org._id,
    userId: doctorUserId,
    specialty: 'General Medicine',
    acceptingAppointments: true,
    slotMinutes: 30,
    weeklyAvailability: [
      { day: 1, start: '09:00', end: '12:00' },
      { day: 1, start: '14:00', end: '17:00' },
      { day: 5, start: '10:00', end: '13:00' },
    ],
  });

  const result = await api().post('/api/v1/ai/chat').set(bearer(patient)).send({ message: 'What is the doctor timing?' });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.reply.flags.scheduleLookup, true);
  assert.match(result.body.data.reply.content, /Monday 9:00 AM-12:00 PM, 2:00 PM-5:00 PM/);
  assert.match(result.body.data.reply.content, /Friday 10:00 AM-1:00 PM/);
  assert.match(result.body.data.reply.content, /Appointments tab for current bookable times/);
  assert.doesNotMatch(result.body.data.reply.content, /\[mock AI\]/);
});


test('agent read requires explicit confirmation and a patient role; arbitrary fields are rejected', async () => {
  const endpoint = '/api/v1/ai/agent/read';
  assert.equal((await api().post(endpoint).send({tool:'reports',confirmed:true})).status,401);
  assert.equal((await api().post(endpoint).set(bearer(patient)).send({tool:'reports'})).status,400);
  assert.equal((await api().post(endpoint).set(bearer(patient)).send({tool:'reports',confirmed:true,patientId:String(patientRecord._id)})).status,400);
  assert.equal((await api().post(endpoint).set(bearer(doctor)).send({tool:'reports',confirmed:true})).status,403);
  const result = await api().post(endpoint).set(bearer(patient)).send({tool:'reports',confirmed:true});
  assert.equal(result.status,200); assert.equal(result.body.data.tool,'reports'); assert.equal(typeof result.body.data.total,'number');
  assert.equal((await api().post('/api/v1/ai/agent/suggest').set(bearer(patient)).send({message:'show doctors'})).status,400);
  const urgent = await api().post('/api/v1/ai/agent/suggest').set(bearer(patient)).send({message:'accident ho gaya',acknowledged:true});
  assert.equal(urgent.status,200);assert.equal(urgent.body.data.kind,'emergency');
});
