/**
 * OPTIONAL browser end-to-end test (not part of `npm test`): drives the real UI with two isolated browser sessions
 * (patient + doctor), a fake camera/microphone and a real WebRTC connection. See tests/e2e/README.md.
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import puppeteer from 'puppeteer-core';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const B = path.resolve(HERE, '../../backend');
const require = createRequire(`${B}/package.json`);
const express = require('express');
const baseMongo = process.env.E2E_MONGODB_URI || 'mongodb://127.0.0.1:27017/axiom_e2e?replicaSet=rs0';
const match = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/axiom_e2e(\?replicaSet=[A-Za-z0-9_-]+)?$/.exec(baseMongo);
if (!match) throw new Error('E2E requires a dedicated local MongoDB replica set and axiom_e2e database prefix. Remote or production URIs are not accepted.');
const runId = randomUUID().replaceAll('-', '');
const testDatabase = `axiom_e2e_${runId}`;
const testUri = baseMongo.replace('/axiom_e2e', `/${testDatabase}`);
Object.assign(process.env, {
  NODE_ENV: 'development', MONGODB_URI: testUri, JWT_ACCESS_SECRET: 't'.repeat(48), FIELD_ENCRYPTION_KEY: 'ab'.repeat(32),
  REQUIRE_EMAIL_VERIFICATION: 'false', ENABLE_TRANSACTIONS: 'true', LOG_LEVEL: 'error', RATE_LIMIT_AUTH_MAX: '10000', RATE_LIMIT_API_MAX: '100000',
  CONSULT_ENFORCE_JOIN_WINDOW: 'false', DOCUMENT_STORAGE_DIR: path.join(os.tmpdir(), `axiom-e2e-storage-${runId}`), DEMO_PAYMENTS_ENABLED: 'true', WEBRTC_STUN_URLS: '', CLIENT_URL: 'http://127.0.0.1:5055', CORS_ORIGINS: 'http://127.0.0.1:5055',
});
const db = await import(`${B}/src/config/db.js`);
const models = await import(`${B}/src/models/index.js`);
const { createApp } = await import(`${B}/src/app.js`);
const { attachRealtime } = await import(`${B}/src/realtime/socket.js`);
const { hashPassword } = await import(`${B}/src/utils/password.js`);
await db.connectDb();
const mongoose = (await import(`${B}/node_modules/mongoose/index.js`)).default;
if (mongoose.connection.name !== testDatabase) throw new Error('Unexpected test database. Refusing to continue.');
await db.syncPermissionCatalog();
await Promise.all(Object.values(models).filter((m) => typeof m?.syncIndexes === 'function').map((m) => m.syncIndexes()));

const PW = 'Test-Password-2026x';
const org = await models.Organization.create({ name: 'E2E Clinic', slug: 'e2e-clinic', status: 'active' });
const mk = async (email, roleKey, firstName, lastName) => {
  const user = await models.User.create({ email, firstName, lastName, status: 'active', emailVerifiedAt: new Date(), passwordHash: await hashPassword(PW, { N: 1024 }), lastActiveOrganizationId: org._id });
  await models.Membership.create({ organizationId: org._id, userId: user._id, roleKey, status: 'active' });
  return user;
};
const doctor = await mk('doctor@e2e.test', 'doctor', 'Meera', 'Rao');
const patientUser = await mk('patient@e2e.test', 'patient', 'Arjun', 'Mehta');
await models.Patient.create({ organizationId: org._id, mrn: 'P-000001', firstName: 'Arjun', lastName: 'Mehta', dateOfBirth: '1990-01-01', userId: patientUser._id });
await models.DoctorProfile.create({ organizationId: org._id, userId: doctor._id, specialty: 'General Medicine', consultationFee: 750, slotMinutes: 30,
  weeklyAvailability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '17:00' })) });

const outer = express();
const dist = path.resolve(HERE, '../../frontend/dist');
outer.use(express.static(dist));
outer.use((req, res, next) => (/^\/(api|socket\.io)/.test(req.path) ? next() : res.sendFile(path.join(dist, 'index.html'))));
outer.use(createApp());
const server = http.createServer(outer);
const rt = attachRealtime(server);
await new Promise((r) => server.listen(5055, '127.0.0.1', r));
const URL_ = 'http://127.0.0.1:5055';

fs.mkdirSync(path.join(HERE, 'shots'), { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); if (!ok) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 25000) => { const t = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() - t > ms) throw new Error(`timeout: ${what}`); await sleep(250); } };
const bodyText = (p) => p.evaluate(() => document.body.innerText);
const hasText = (p, t) => until(async () => (await bodyText(p)).includes(t), `text "${t}"`);
const clickBtn = async (p, label, scope = 'button, a') => { await until(() => p.evaluate((l, sc) => { const el = [...document.querySelectorAll(sc)].find((e) => e.innerText?.trim().startsWith(l) && !e.disabled); if (el) { el.click(); return true; } return false; }, label, scope), `click "${label}"`); };

const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: 'shell', protocolTimeout: 60000,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-zygote', '--window-size=1280,900'] });
const newSession = async () => { const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport({ width: 1280, height: 900 }); page.on('response', async (r) => { if (r.request().method() === 'POST' && r.url().includes('/pay')) console.log('  [pay response]', r.status(), (await r.text().catch(()=> '')).slice(0,300)); }); page.on('pageerror', (e) => console.log('  [pageerror]', e.message)); return page; };
const login = async (page, email) => {
  await page.goto(`${URL_}/login`); await page.waitForSelector('input[type=email]');
  await page.type('input[type=email]', email); await page.type('input[type=password]', PW); await clickBtn(page, 'Sign in', 'button');
  await until(async () => !page.url().includes('/login'), 'logged in');
};
try {
  const P = await newSession(); const D = await newSession(); globalThis.__P = P; globalThis.__D = D;
  await login(P, 'patient@e2e.test'); await login(D, 'doctor@e2e.test');
  check('patient and doctor sign in through the real login screen', P.url().includes('/patient') && D.url().includes('/doctor'));

  for (const page of [P, D]) {
    for (const width of [320, 375, 768, 1280, 1920]) {
      await page.setViewport({ width, height: 900 });
      await page.waitForSelector('main');
      await sleep(300);
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      check(`${page === P ? 'patient' : 'doctor'} dashboard fits ${width}px`, fits);
    }
    await page.setViewport({ width: 1280, height: 900 });
  }

  // ---------- doctor dashboard shows online settings
  await hasText(D, 'Offering:');
  check('doctor dashboard shows requests + availability panel', (await bodyText(D)).includes('Offering: in-person, chat, video') && (await bodyText(D)).includes('Fee ₹750'));

  // ---------- patient books a VIDEO consultation
  await P.goto(`${URL_}/patient/appointments`); await hasText(P, 'Book appointment');
  await clickBtn(P, 'Book appointment', 'button');
  await P.waitForSelector('[aria-label="Choose doctor"] button', { timeout: 15000 });
  await clickBtn(P, 'Meera', '[aria-label="Choose doctor"] button');
  await hasText(P, 'Consultation type');
  const types = await P.evaluate(() => [...document.querySelectorAll('input[name=visitType]')].length);
  const enabled = await P.evaluate(() => [...document.querySelectorAll('input[name=visitType]')].filter((i) => !i.disabled).length);
  check('booking shows In-person, Chat AND Video, all selectable (default for a doctor who never chose types)', types === 3 && enabled === 3, `${enabled}/${types} enabled`);
  await P.evaluate(() => { const r = [...document.querySelectorAll('input[name=visitType]')].find((i) => i.closest('label').innerText.includes('Video')); r.click(); });
  await clickBtn(P, 'Continue', '[role=dialog] button');
  await P.waitForSelector('[role=dialog] input[type=date]');
  // tomorrow
  const tomorrow = new Date(Date.now() + 36 * 3600e3).toISOString().slice(0, 10);
  await P.evaluate((d) => { const inp = document.querySelector('[role=dialog] input[type=date]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(inp, d); inp.dispatchEvent(new Event('input', { bubbles: true })); }, tomorrow);
  await until(() => P.evaluate(() => document.querySelectorAll('[role=radio]:not([disabled])').length > 0), 'slots');
  await P.evaluate(() => document.querySelectorAll('[role=radio]:not([disabled])')[2].click());
  await clickBtn(P, 'Continue', '[role=dialog] button');
  await until(async () => (await bodyText(P)).includes('Consultation fee'), 'fee box');
  const feeShown = (await bodyText(P)).includes('₹750');
  check('fee ₹750 (doctor\'s fee) is shown BEFORE payment, on the booking form', feeShown);
  await P.screenshot({ path: path.join(HERE, 'shots/1-booking.png') });
  await clickBtn(P, 'Continue to payment', 'button');
  await hasText(P, 'Pay for your appointment');
  const payText = await bodyText(P);
  check('payment screen shows Total payable ₹750 and the demo notice', payText.includes('Total payable') && payText.includes('₹750') && payText.includes('no money is charged'));
  await P.screenshot({ path: path.join(HERE, 'shots/2-payment.png') });
  // declined first
  await P.evaluate(() => { [...document.querySelectorAll('[role=dialog] input[type=checkbox]')][0].click(); });
  await clickBtn(P, 'Pay ₹750', '[role=dialog] button'); await hasText(P, 'You have not been charged');
  check('simulated declined payment shows an error and stays unpaid', (await models.Payment.findOne({ organizationId: org._id }).lean()).status === 'pending');
  await P.evaluate(() => { [...document.querySelectorAll('[role=dialog] input[type=checkbox]')][0].click(); });
  await clickBtn(P, 'Pay ₹750', '[role=dialog] button'); await hasText(P, 'Payment successful');
  const rec = await bodyText(P);
  check('demo payment succeeds with receipt number', /RCPT-\d{6}/.test(rec) && rec.includes('DEMO-'), (rec.match(/RCPT-\d+/) || [])[0]);
  await P.screenshot({ path: path.join(HERE, 'shots/3-paid.png') });

  const appt = await models.Appointment.findOne({ organizationId: org._id, mode: 'video' }).lean();
  const payment = await models.Payment.findOne({ organizationId: org._id, appointmentId: appt._id }).lean();
  check('database: payment saved as paid, amount 75000 paise, matches doctor fee', payment.status === 'paid' && payment.amountMinor === 75000 && appt.paymentStatus === 'paid', `${payment.status} ${payment.amountMinor}`);
  await clickBtn(P, 'Close', 'button');

  // ---------- doctor receives the request live and accepts
  await D.goto(`${URL_}/doctor/consultation-requests`);
  await hasText(D, 'Arjun Mehta');
  check('doctor sees the paid request with amount', (await bodyText(D)).includes('₹750'));
  await D.screenshot({ path: path.join(HERE, 'shots/4-requests.png') });
  await clickBtn(D, 'Accept', 'button'); await hasText(D, 'No pending requests');
  check('doctor accepts the request', (await models.Appointment.findOne({ organizationId: org._id, _id: appt._id }).lean()).online.requestStatus === 'accepted');

  // ---------- both enter the room; real WebRTC
  await P.goto(`${URL_}/patient/consultations/${appt._id}`); await D.goto(`${URL_}/doctor/consultations/${appt._id}`);
  await hasText(P, 'Join video call'); await hasText(D, 'Join video call');
  await clickBtn(D, 'Join video call', 'button'); await sleep(1200); await clickBtn(P, 'Join video call', 'button');
  const live = (p) => until(async () => (await bodyText(p)).includes('Live ·'), 'Live badge', 30000);
  await Promise.all([live(P), live(D)]);
  check('both sides reach "Live" (WebRTC connected via Socket.IO signaling)', true);
  const media = (p) => p.evaluate(async () => {
    const v = [...document.querySelectorAll('video')].find((x) => x.srcObject && x.srcObject.getVideoTracks().length && !x.muted);
    if (!v) return { ok: false, why: 'no remote video element' };
    await new Promise((r) => setTimeout(r, 1500));
    const t0 = v.currentTime; await new Promise((r) => setTimeout(r, 1500));
    return { ok: v.videoWidth > 0 && v.currentTime > t0, w: v.videoWidth, h: v.videoHeight, advanced: v.currentTime - t0, tracks: v.srcObject.getTracks().map((t) => t.kind + ':' + t.readyState).join(',') };
  });
  const [mp, md] = await Promise.all([media(P), media(D)]);
  check('patient is RECEIVING doctor\'s live video (frames advancing)', mp.ok, JSON.stringify(mp));
  check('doctor is RECEIVING patient\'s live video (frames advancing)', md.ok, JSON.stringify(md));
  await P.screenshot({ path: path.join(HERE, 'shots/5-video-patient.png') }); await D.screenshot({ path: path.join(HERE, 'shots/6-video-doctor.png') });

  // mute indicator
  await P.evaluate(() => document.querySelector('[aria-label="Mute microphone"]').click());
  await hasText(D, 'is muted');
  check('muting on one side is shown to the other', true);

  // ---------- chat both ways + report sharing
  await P.type('textarea[aria-label=Message]', 'Hello doctor, I have had fever for two days'); await P.keyboard.press('Enter');
  await hasText(D, 'fever for two days');
  check('patient -> doctor chat message delivered in real time', true);
  await D.type('textarea[aria-label=Message]', 'Please share your recent blood report'); await D.keyboard.press('Enter');
  await hasText(P, 'recent blood report');
  check('doctor -> patient chat message delivered in real time', true);
  fs.writeFileSync(path.join(HERE, '.report.pdf'), '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
  const fileInput = await P.$('input[type=file]'); await fileInput.uploadFile(path.join(HERE, '.report.pdf'));
  await hasText(D, 'report.pdf');
  check('patient shares a medical report; doctor receives it live', true);
  await D.screenshot({ path: path.join(HERE, 'shots/7-chat-doctor.png') });
  check('database: chat history persisted (2 text + 1 file + 1 system)', (await models.ChatMessage.countDocuments({ organizationId: org._id, appointmentId: appt._id })) === 4, String(await models.ChatMessage.countDocuments({ organizationId: org._id })));

  // reload patient page: history survives + call stays possible
  await P.reload(); await hasText(P, 'fever for two days');
  check('after a page reload the chat history is restored from the database', true);

  // ---------- doctor ends consultation
  await clickBtn(D, 'End consultation', 'button'); await clickBtn(D, 'End consultation', '[role=dialog] button, [role=alertdialog] button');
  await hasText(P, 'This consultation has ended'); await hasText(P, 'This chat is read-only');
  check('doctor ends the consultation: patient room turns into a read-only transcript', true);
  check('database: appointment completed', (await models.Appointment.findOne({ organizationId: org._id, _id: appt._id }).lean()).status === 'completed');

  // ---------- history
  await P.goto(`${URL_}/patient/consultations`); await hasText(P, 'RCPT-');
  const h = await bodyText(P);
  check('patient consultation history shows doctor, type, payment amount + receipt, message count', h.includes('Meera') && h.includes('₹750') && h.includes('Paid'));
  await P.screenshot({ path: path.join(HERE, 'shots/8-history.png') });
  await D.goto(`${URL_}/doctor/consultations`); await hasText(D, 'Arjun');
  check('doctor consultation history lists it too', (await bodyText(D)).includes('₹750'));

  // ---------- edit an appointment: change its type from the UI
  await P.goto(`${URL_}/patient/appointments`); await hasText(P, 'Book appointment');
  await clickBtn(P, 'Book appointment', 'button');
  await P.waitForSelector('[aria-label="Choose doctor"] button', { timeout: 15000 });
  await clickBtn(P, 'Meera', '[aria-label="Choose doctor"] button');
  await hasText(P, 'Consultation type');
  await clickBtn(P, 'Continue', '[role=dialog] button');
  await P.waitForSelector('[role=dialog] input[type=date]');
  const day2 = new Date(Date.now() + 60 * 3600e3).toISOString().slice(0, 10);
  await P.evaluate((d) => { const inp = document.querySelector('[role=dialog] input[type=date]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, d); inp.dispatchEvent(new Event('input', { bubbles: true })); }, day2);
  await until(() => P.evaluate(() => document.querySelectorAll('[role=radio]:not([disabled])').length > 0), 'slots 2');
  await P.evaluate(() => document.querySelectorAll('[role=radio]:not([disabled])')[1].click());
  await clickBtn(P, 'Continue', '[role=dialog] button');
  const payRadios = await P.evaluate(() => [...document.querySelectorAll('input[name=paymentMode]')].map((i) => i.closest('label').innerText.split('\n')[0]));
  check('in-person booking shows the payment choice: pay at clinic / pay online', payRadios.length === 2 && payRadios.some((t) => t.includes('clinic')) && payRadios.some((t) => t.includes('online')), payRadios.join(' | '));
  await clickBtn(P, 'Confirm booking', '[role=dialog] button');
  await until(async () => (await bodyText(P)).includes('In-person'), 'in-person row');
  const inPerson = await until(() => models.Appointment.findOne({ organizationId: org._id, mode: 'in_person' }).lean(), 'in-person appointment saved');
  check('in-person booking offers Pay online / Pay at the clinic, default clinic -> status offline_due', !!inPerson && inPerson.paymentStatus === 'offline_due' && inPerson.paymentMode === 'offline' && inPerson.amountMinor === 75000);
  await until(async () => !(await bodyText(P)).includes('Confirm booking'), 'booking modal closed');
  await clickBtn(P, 'Edit', 'button');
  await hasText(P, 'Edit appointment');
  const editTypes = await P.evaluate(() => [...document.querySelectorAll('[role=dialog] input[name=visitType]')].filter((i) => !i.disabled).length);
  check('Edit appointment shows all 3 visit types', editTypes === 3, String(editTypes));
  await P.evaluate(() => [...document.querySelectorAll('[role=dialog] input[name=visitType]')].find((i) => i.closest('label').innerText.includes('Chat')).click());
  await hasText(P, 'You pay ₹750');
  check('switching to Chat in Edit explains the fee (₹750) before saving', true);
  await clickBtn(P, 'Save and pay', '[role=dialog] button');
  await hasText(P, 'Pay for your appointment');
  await clickBtn(P, 'Pay ₹750', '[role=dialog] button'); await hasText(P, 'Payment successful');
  const edited = await models.Appointment.findOne({ organizationId: org._id, _id: inPerson._id }).lean();
  check('edited appointment is now a paid chat consultation awaiting the doctor', edited.mode === 'chat' && edited.paymentStatus === 'paid' && edited.online.requestStatus === 'pending', `${edited.mode}/${edited.paymentStatus}`);

  // ---------- an UNPAID online consultation cannot be used (UI), and the clinic can collect an offline payment (UI)
  const pat = await models.Patient.findOne({ organizationId: org._id }).lean();
  const mkAppt = (offsetH, over) => models.Appointment.create({ organizationId: org._id, patientId: pat._id, doctorUserId: doctor._id, start: new Date(Date.now() + offsetH * 3600e3), end: new Date(Date.now() + offsetH * 3600e3 + 1800e3), status: 'scheduled', active: true, bookedBy: patientUser._id, bookedVia: 'patient', amountMinor: 75000, ...over });
  const unpaid = await mkAppt(96, { mode: 'video', paymentStatus: 'pending', paymentMode: 'online', paymentDueAt: new Date(Date.now() + 600e3), online: { requestStatus: 'accepted' } });
  await models.Payment.create({ organizationId: org._id, appointmentId: unpaid._id, patientId: pat._id, doctorUserId: doctor._id, mode: 'video', amountMinor: 75000, status: 'pending', provider: 'demo' });
  await P.goto(`${URL_}/patient/consultations/${unpaid._id}`);
  await hasText(P, 'Complete the online payment');
  const pt = await bodyText(P);
  check('unpaid video consultation: room is locked, no Join button, no chat box', !pt.includes('Join video call') && !(await P.$('textarea[aria-label=Message]')) && pt.includes('Complete the online payment'));
  await P.screenshot({ path: path.join(HERE, 'shots/9-unpaid-locked.png') });
  const clinic = await mkAppt(0.1, { mode: 'in_person', paymentStatus: 'offline_due', paymentMode: 'offline' });
  await models.Payment.create({ organizationId: org._id, appointmentId: clinic._id, patientId: pat._id, doctorUserId: doctor._id, mode: 'in_person', amountMinor: 75000, status: 'pending', provider: 'offline' });
  await D.goto(`${URL_}/doctor/appointments`);
  await until(async () => (await bodyText(D)).includes('Collect'), 'collect button', 30000);
  await D.screenshot({ path: path.join(HERE, 'shots/10-collect.png') });
  await clickBtn(D, 'Collect', 'button'); await hasText(D, 'Received by');
  await clickBtn(D, 'Received', '[role=dialog] button'); await hasText(D, 'Payment recorded');
  const done = await models.Appointment.findOne({ organizationId: org._id, _id: clinic._id }).lean();
  const rcp = await models.Payment.findOne({ organizationId: org._id, appointmentId: clinic._id }).lean();
  check('clinic collects an offline payment: appointment paid + receipt issued', done.paymentStatus === 'paid' && /^RCPT-\d{6}$/.test(rcp.receiptNumber) && rcp.method === 'cash', rcp.receiptNumber);
} catch (err) {
  console.log('ABORTED:', err.message); process.exitCode = 1;
  for (const [n, p] of Object.entries({ P: globalThis.__P, D: globalThis.__D })) if (p) console.log(`--- ${n} page text ---\n`, (await bodyText(p).catch(() => '')).slice(0, 900));
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
await browser.close(); await rt.close(); server.close();
if (mongoose.connection.name === testDatabase) await mongoose.connection.dropDatabase();
await db.disconnectDb();
fs.rmSync(process.env.DOCUMENT_STORAGE_DIR, { recursive: true, force: true });
process.exit(process.exitCode ?? 0);
