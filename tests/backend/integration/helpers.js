import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let replSet;
let appInstance;
let httpServer;
let rt;
let storageDir;

/** Boots an in-memory replica set (transactions need one) and the real Express app. */
export async function startTestApp({ realtime = false, aiProvider = 'disabled' } = {}) {
  if (!['disabled', 'mock'].includes(aiProvider)) throw new Error('Integration tests cannot use external AI providers');
  storageDir = await mkdtemp(join(tmpdir(), 'axiom-integration-'));
  let db;
  try {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DOCUMENT_STORAGE_DIR: storageDir,
    AI_PROVIDER: aiProvider,
    MAIL_TRANSPORT: 'console',
    DEMO_PAYMENTS_ENABLED: 'true',
    SEED_DEMO: 'false',
    MONGODB_URI: replSet.getUri('axiom_test'),
    JWT_ACCESS_SECRET: 't'.repeat(48),
    FIELD_ENCRYPTION_KEY: 'ab'.repeat(32),
    REQUIRE_EMAIL_VERIFICATION: 'false',
    ENABLE_TRANSACTIONS: 'true',
    MAX_FAILED_LOGINS: '3',
    RATE_LIMIT_AUTH_MAX: '10000',
    RATE_LIMIT_API_MAX: '100000',
    LOG_LEVEL: 'error',
  });
  db = await import('../../../backend/src/config/db.js');
  const { createApp } = await import('../../../backend/src/app.js');
  await db.connectDb();
  const models = await import('../../../backend/src/models/index.js');
  await Promise.all(Object.values(models).filter((m) => typeof m?.syncIndexes === 'function').map((m) => m.syncIndexes()));
  appInstance = createApp();
  if (realtime) {
    // Real HTTP server + Socket.IO on an ephemeral port, so tests can connect real socket.io clients.
    const { createServer } = await import('node:http');
    const { attachRealtime } = await import('../../../backend/src/realtime/socket.js');
    httpServer = createServer(appInstance);
    rt = attachRealtime(httpServer);
    await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
    return { app: appInstance, db, models, url: `http://127.0.0.1:${httpServer.address().port}` };
  }
  return { app: appInstance, db, models };
  } catch (error) {
    await stopTestApp(db).catch(() => {});
    throw error;
  }
}

export async function stopTestApp(db) {
  try {
    if (rt) { await rt.close(); rt = null; }
    if (httpServer?.listening) await new Promise((r) => httpServer.close(r));
  } finally {
    try { await db?.disconnectDb(); } finally {
      try { await replSet?.stop(); } finally {
        if (storageDir) await rm(storageDir, { recursive: true, force: true });
        storageDir = undefined; replSet = undefined; httpServer = undefined;
      }
    }
  }
}

export const api = () => request(appInstance);
export const PASSWORD = 'Test-Password-2026x';

/** Create a user + membership directly (fast path for fixtures). */
export async function makeUser(models, { org, email, roleKey, firstName = 'Test', lastName = 'User', platformRole = 'none' }) {
  const { hashPassword } = await import('../../../backend/src/utils/password.js');
  const user = await models.User.create({
    email, firstName, lastName, platformRole, status: 'active', emailVerifiedAt: new Date(),
    passwordHash: await hashPassword(PASSWORD, { N: 1024 }), lastActiveOrganizationId: org?._id,
  });
  const membership = org ? await models.Membership.create({ organizationId: org._id, userId: user._id, roleKey, status: 'active' }) : null;
  return { user, membership };
}

export async function makeOrg(models, name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return models.Organization.create({ name, slug, status: 'active' });
}

export async function makePatient(models, org, firstName, lastName, extra = {}) {
  const seq = await models.nextSequence(org._id, 'patient');
  return models.Patient.create({ organizationId: org._id, mrn: `P-${String(seq).padStart(6, '0')}`, firstName, lastName, dateOfBirth: '1990-01-01', ...extra });
}

export async function loginAs(email, password = PASSWORD) {
  const res = await api().post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200 || !res.body.data?.accessToken) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.accessToken, cookies: res.headers['set-cookie'], body: res.body.data };
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
