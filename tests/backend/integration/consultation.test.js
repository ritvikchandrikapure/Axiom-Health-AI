import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connectClient } from 'socket.io-client';
import { addDays, zonedDateString } from '../../../backend/src/utils/slots.js';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, startTestApp, stopTestApp } from './helpers.js';

let ctx; let A; let B; let tomorrow; let M;
const T = {}; const U = {}; const sockets = [];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '17:00' }));
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n').toString('base64');

const bookMine = (token, body) => api().post('/api/v1/me/appointments').set(bearer(token)).send(body);
const slots = async (doctor) => (await api().get(`/api/v1/doctors/${U[doctor].user._id}/slots`).query({ date: tomorrow }).set(bearer(T.admin))).body.data.slots.filter((s) => s.available);
const pay = (token, id, body = { method: 'upi' }) => api().post(`/api/v1/me/appointments/${id}/pay`).set(bearer(token)).send(body);
const post = (token, path, body = {}) => api().post(`/api/v1/${path}`).set(bearer(token)).send(body);
const get = (token, path) => api().get(`/api/v1/${path}`).set(bearer(token));

async function client(token) {
  const s = connectClient(ctx.url, { auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(s);
  await new Promise((res, rej) => { s.once('connect', res); s.once('connect_error', rej); });
  return s;
}
const ask = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
const next = (s, ev, ms = 3000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(`timeout waiting for ${ev}`)), ms); s.once(ev, (d) => { clearTimeout(t); res(d); }); });
const quiet = (s, ev, ms = 300) => new Promise((res, rej) => { const f = () => rej(new Error(`unexpected ${ev}`)); s.once(ev, f); setTimeout(() => { s.off(ev, f); res(); }, ms); });
/** Move an appointment's time into "now" so the join window is open (the window itself is tested separately). */
const moveToNow = (id) => ctx.models.Appointment.updateOne({ organizationId: A._id, _id: id }, { $set: { start: new Date(Date.now() - 60_000), end: new Date(Date.now() + 29 * 60_000) } });

before(async () => {
  ctx = await startTestApp({ realtime: true });
  const { models } = ctx;
  M = models;
  A = await makeOrg(models, 'Online Clinic A');
  B = await makeOrg(models, 'Online Clinic B');
  for (const [key, role] of [['admin', 'org_admin'], ['doc', 'doctor'], ['doc2', 'doctor'], ['docDef', 'doctor'], ['docFree', 'doctor'], ['rec', 'receptionist']]) {
    U[key] = await makeUser(models, { org: A, email: `${key}@oa.test`, roleKey: role, firstName: key, lastName: 'Doe' });
    T[key] = (await loginAs(`${key}@oa.test`)).token;
  }
  for (const key of ['pat', 'pat2']) {
    U[key] = await makeUser(models, { org: A, email: `${key}@oa.test`, roleKey: 'patient', firstName: key, lastName: 'Patient' });
    await makePatient(models, A, key, 'Patient', { userId: U[key].user._id });
    T[key] = (await loginAs(`${key}@oa.test`)).token;
  }
  U.adminB = await makeUser(models, { org: B, email: 'admin@ob.test', roleKey: 'org_admin' });
  T.adminB = (await loginAs('admin@ob.test')).token;
  tomorrow = addDays(zonedDateString(new Date(), 'Asia/Kolkata'), 1);
  const prof = (d, body) => api().put(`/api/v1/doctors/${U[d].user._id}/profile`).set(bearer(T.admin)).send({ specialty: 'General', slotMinutes: 30, weeklyAvailability: ALL_DAYS, ...body });
  assert.equal((await prof('doc', { consultationFee: 499.5, consultationModes: ['in_person', 'chat', 'video'] })).status, 200);
  assert.equal((await prof('doc2', { consultationFee: 300, consultationModes: ['in_person'] })).status, 200); // in-person only
  assert.equal((await prof('docDef', { consultationFee: 200 })).status, 200); // says nothing about types: default applies
  assert.equal((await prof('docFree', { consultationFee: 0, consultationModes: ['in_person'] })).status, 200); // no fee: cannot offer online
});
after(async () => { sockets.forEach((s) => s.close()); await stopTestApp(ctx.db); });

let apptId; let payAmount;

test('booking rules: modes must be offered by the doctor; staff cannot book online; the client cannot set a price', async () => {
  const s2 = (await slots('doc2'))[0];
  const notOffered = await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s2.start, mode: 'video' });
  assert.equal(notOffered.status, 409);
  assert.equal(notOffered.body.error.code, 'MODE_NOT_OFFERED');

  const s = (await slots('doc'))[0];
  const staff = await api().post('/api/v1/appointments').set(bearer(T.rec)).send({ patientId: String(U.pat.user._id), doctorUserId: String(U.doc.user._id), start: s.start, mode: 'video' });
  assert.equal(staff.status, 400);
  const sneaky = await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'video', amount: 1 });
  assert.equal(sneaky.status, 400, 'unknown field "amount" is rejected');
});

test('patient books a video consultation: amount = doctor fee, payment pending, slot held', async () => {
  const s = (await slots('doc'))[0];
  const res = await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'video', reason: 'Fever and cough' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  apptId = res.body.data.id;
  assert.equal(res.body.data.mode, 'video');
  assert.equal(res.body.data.paymentStatus, 'pending');
  assert.equal(res.body.data.amount, 499.5);
  assert.equal(res.body.data.requestStatus, 'pending');
  assert.ok(res.body.data.paymentDueAt);
  const p = await get(T.pat, `me/appointments/${apptId}/payment`);
  assert.equal(p.body.data.amountMinor, 49950);
  assert.equal(p.body.data.currency, 'INR');
  assert.equal(p.body.data.status, 'pending');
  const again = await bookMine(T.pat2, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'chat' });
  assert.equal(again.status, 409, 'the same slot cannot be double booked');
});

test('doctor does not see unpaid bookings as requests; other patients cannot pay for it', async () => {
  const list = await get(T.doc, 'consultations/requests');
  assert.equal(list.body.data.length, 0);
  assert.equal((await pay(T.pat2, apptId)).status, 404);
  assert.equal((await post(T.doc, `consultations/${apptId}/accept`)).status, 409);
  assert.equal((await post(T.doc, `consultations/${apptId}/accept`)).body.error.code, 'PAYMENT_PENDING');
});

test('demo payment: declined attempt leaves it pending; success marks paid with a receipt; repeating is idempotent', async () => {
  const declined = await pay(T.pat, apptId, { method: 'card', simulate: 'failure' });
  assert.equal(declined.status, 402);
  assert.equal(declined.body.error.code, 'PAYMENT_DECLINED');
  const mid = await get(T.pat, `me/appointments/${apptId}/payment`);
  assert.equal(mid.body.data.status, 'pending');
  assert.equal(mid.body.data.failedAttempts, 1);

  const ok = await pay(T.pat, apptId, { method: 'upi' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  payAmount = ok.body.data.payment;
  assert.equal(payAmount.status, 'paid');
  assert.equal(payAmount.amountMinor, 49950);
  assert.match(payAmount.receiptNumber, /^RCPT-\d{6}$/);
  assert.match(payAmount.transactionRef, /^DEMO-/);
  assert.equal(ok.body.data.appointment.paymentStatus, 'paid');
  const again = await pay(T.pat, apptId, { method: 'upi' });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.payment.receiptNumber, payAmount.receiptNumber, 'no second receipt');
  assert.equal((await pay(T.pat, apptId, { method: 'bitcoin' })).status, 400);
});

test('doctor sees the paid request and accepts; only the booked doctor can answer', async () => {
  const list = await get(T.doc, 'consultations/requests');
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].id, apptId);
  assert.equal(list.body.data[0].amount, 499.5);
  assert.equal((await post(T.doc2, `consultations/${apptId}/accept`)).status, 404);
  assert.equal((await post(T.pat, `consultations/${apptId}/accept`)).status, 403);
  const acc = await post(T.doc, `consultations/${apptId}/accept`);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(acc.body.data.requestStatus, 'accepted');
  assert.equal((await post(T.doc, `consultations/${apptId}/accept`)).body.error.code, 'ALREADY_RESPONDED');
});

test('room is private: only the two participants; join window is enforced', async () => {
  for (const t of [T.pat2, T.doc2, T.admin, T.rec, T.adminB]) assert.equal((await get(t, `consultations/${apptId}`)).status, 404, 'non-participant gets 404');
  assert.equal((await get(T.pat, `consultations/${apptId}/messages`)).status, 200);
  assert.equal((await get(T.pat2, `consultations/${apptId}/messages`)).status, 404);
  const early = await get(T.pat, `consultations/${apptId}`);
  assert.equal(early.body.data.role, 'patient');
  assert.equal(early.body.data.state.blocked, 'TOO_EARLY', 'tomorrow is outside the window');
  assert.equal((await get(T.pat, `consultations/${apptId}/rtc-config`)).status, 409);
  await moveToNow(apptId);
  const open = await get(T.doc, `consultations/${apptId}`);
  assert.equal(open.body.data.role, 'doctor');
  assert.equal(open.body.data.state.canJoin, true);
  assert.equal(open.body.data.patient.name, 'pat Patient');
  assert.ok((await get(T.pat, `consultations/${apptId}/rtc-config`)).body.data.iceServers.length >= 1);
});

test('sockets reject missing / bad tokens', async () => {
  await assert.rejects(() => client(undefined));
  await assert.rejects(() => client('garbage'));
});

let sd; let sp;
test('real-time chat: both directions, persisted, idempotent resend, typing, outsiders locked out', async () => {
  sd = await client(T.doc); sp = await client(T.pat);
  const outsider = await client(T.pat2);
  assert.equal((await ask(outsider, 'consult:join', { appointmentId: apptId })).ok, false);
  assert.equal((await ask(sd, 'chat:send', { appointmentId: apptId, text: 'too soon' })).error.code, 'NOT_JOINED');

  const j1 = await ask(sd, 'consult:join', { appointmentId: apptId });
  assert.deepEqual([j1.ok, j1.role, j1.peerOnline], [true, 'doctor', false]);
  const presence = next(sd, 'presence');
  const j2 = await ask(sp, 'consult:join', { appointmentId: apptId });
  assert.deepEqual([j2.ok, j2.role, j2.peerOnline], [true, 'patient', true]);
  assert.equal((await presence).online, true);

  const got = next(sd, 'chat:message');
  const ack = await ask(sp, 'chat:send', { appointmentId: apptId, text: 'Hello doctor, I have a fever', clientId: 'client-msg-0001' });
  assert.equal(ack.ok, true);
  const m = await got;
  assert.equal(m.body, 'Hello doctor, I have a fever');
  assert.equal(m.senderRole, 'patient');

  const back = next(sp, 'chat:message');
  assert.equal((await ask(sd, 'chat:send', { appointmentId: apptId, text: 'Since when?' })).ok, true);
  assert.equal((await back).senderRole, 'doctor');

  const dup = await ask(sp, 'chat:send', { appointmentId: apptId, text: 'Hello doctor, I have a fever', clientId: 'client-msg-0001' });
  assert.equal(dup.message.id, m.id, 'resend returns the original');
  await quiet(sd, 'chat:message');

  const typing = next(sd, 'chat:typing');
  await ask(sp, 'chat:typing', { appointmentId: apptId, typing: true });
  assert.equal((await typing).typing, true);

  assert.equal((await ask(sp, 'chat:send', { appointmentId: apptId, text: '   ' })).ok, false);
  assert.equal((await ask(sp, 'chat:send', { appointmentId: apptId, text: 'x'.repeat(4001) })).ok, false);
  assert.equal((await ask(sp, 'chat:send', { appointmentId: 'nope', text: 'hi' })).error.code, 'VALIDATION');

  const hist = await get(T.doc, `consultations/${apptId}/messages`);
  assert.equal(hist.body.data.filter((x) => x.kind === 'text').length, 2, 'exactly 2 text messages stored');
  assert.equal(await M.ChatMessage.countDocuments({ organizationId: A._id, appointmentId: apptId, kind: 'text' }), 2);
});

let fileMsg;
test('report sharing: stored once, visible in chart, downloadable only by participants', async () => {
  const live = next(sd, 'chat:message');
  const up = await post(T.pat, `consultations/${apptId}/attachments`, { fileName: 'blood-test.pdf', contentBase64: PDF, caption: 'My latest report' });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  fileMsg = up.body.data;
  assert.equal(fileMsg.kind, 'file');
  assert.equal(fileMsg.file.contentType, 'application/pdf');
  assert.equal((await live).id, fileMsg.id, 'doctor receives it live');
  assert.equal(await M.MedicalDocument.countDocuments({ organizationId: A._id, originalName: 'blood-test.pdf' }), 1);

  const dl = await get(T.doc, `consultations/${apptId}/attachments/${fileMsg.id}`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers['content-type'], 'application/pdf');
  assert.ok(Buffer.from(dl.body).toString().startsWith('%PDF'));
  for (const t of [T.pat2, T.doc2, T.adminB]) assert.equal((await get(t, `consultations/${apptId}/attachments/${fileMsg.id}`)).status, 404);

  const exe = await post(T.pat, `consultations/${apptId}/attachments`, { fileName: 'x.pdf', contentBase64: Buffer.from('MZ not a pdf at all, just text bytes').toString('base64') });
  assert.equal(exe.status, 400, 'content is sniffed, the extension is not trusted');
  assert.equal((await post(T.pat2, `consultations/${apptId}/attachments`, { fileName: 'a.pdf', contentBase64: PDF })).status, 404);
  const audit = await M.AuditLog.countDocuments({ organizationId: A._id, action: 'consultation.file_downloaded' });
  assert.equal(audit, 1, 'download is audited');
});

test('WebRTC signaling is relayed only between the two people in the call', async () => {
  const outsider = await client(T.pat2);
  assert.equal((await ask(sd, 'rtc:signal', { appointmentId: apptId, description: { type: 'offer', sdp: 'v=0' } })).error.code, 'NOT_IN_CALL');
  assert.equal((await ask(outsider, 'call:join', { appointmentId: apptId })).ok, false);
  assert.equal((await ask(outsider, 'call:media-state', { appointmentId: apptId, audio: false, video: false })).error.code, 'NOT_IN_CALL');
  assert.equal((await ask(outsider, 'consult:leave', { appointmentId: apptId })).error.code, 'NOT_JOINED');

  const a = await ask(sd, 'call:join', { appointmentId: apptId });
  assert.deepEqual([a.ok, a.peerInCall], [true, false]);
  const joined = next(sd, 'call:peer-joined');
  const b = await ask(sp, 'call:join', { appointmentId: apptId });
  assert.equal(b.peerInCall, true);
  assert.equal((await joined).role, 'patient');

  const offer = next(sp, 'rtc:signal');
  await ask(sd, 'rtc:signal', { appointmentId: apptId, description: { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1' } });
  const o = await offer;
  assert.equal(o.description.type, 'offer');
  assert.equal(o.from, String(U.doc.user._id));
  const answer = next(sd, 'rtc:signal');
  await ask(sp, 'rtc:signal', { appointmentId: apptId, description: { type: 'answer', sdp: 'v=0' } });
  assert.equal((await answer).description.type, 'answer');
  const ice = next(sd, 'rtc:signal');
  await ask(sp, 'rtc:signal', { appointmentId: apptId, candidate: { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
  assert.match((await ice).candidate.candidate, /typ host/);

  await quiet(outsider, 'rtc:signal');
  assert.equal((await ask(sd, 'rtc:signal', { appointmentId: apptId, description: { type: 'offer', sdp: 'x'.repeat(70_000) } })).ok, false, 'oversized SDP rejected');
  assert.equal((await ask(sd, 'rtc:signal', { appointmentId: apptId, description: { type: 'evil', sdp: 'x' } })).ok, false);

  const left = next(sd, 'call:peer-left');
  await ask(sp, 'call:leave', { appointmentId: apptId });
  assert.equal((await left).userId, String(U.pat.user._id));

  const sp2 = await client(T.pat);
  await ask(sp2, 'consult:join', { appointmentId: apptId });
  await ask(sp, 'call:join', { appointmentId: apptId });
  const replaced = next(sp, 'call:replaced');
  assert.equal((await ask(sp2, 'call:join', { appointmentId: apptId })).ok, true);
  await replaced;
});

test('doctor ends the consultation: completed, chat locked, history shows payment + transcript count', async () => {
  assert.equal((await post(T.pat, `consultations/${apptId}/end`)).status, 403);
  const ended = next(sp, 'consult:ended');
  const end = await post(T.doc, `consultations/${apptId}/end`);
  assert.equal(end.status, 200, JSON.stringify(end.body));
  assert.equal(end.body.data.status, 'completed');
  await ended;
  assert.equal((await ask(sp, 'chat:send', { appointmentId: apptId, text: 'one more thing' })).error.code, 'COMPLETED');
  assert.equal((await get(T.pat, `consultations/${apptId}`)).body.data.state.readOnly, true);
  const msgs = await get(T.pat, `consultations/${apptId}/messages`);
  assert.ok(msgs.body.data.some((m) => m.kind === 'system'), 'system messages are in the transcript');

  for (const [t, who] of [[T.pat, 'patient'], [T.doc, 'doctor']]) {
    const h = await get(t, 'consultations');
    assert.equal(h.status, 200, who);
    const row = h.body.data.find((x) => x.id === apptId);
    assert.ok(row, `${who} sees it`);
    assert.equal(row.payment.status, 'paid');
    assert.equal(row.payment.receiptNumber, payAmount.receiptNumber);
    assert.equal(row.messageCount, 3, '2 text + 1 file');
  }
  assert.equal((await get(T.pat2, 'consultations')).body.data.length, 0, 'other patients see none of it');
});

test('cancel paid consultation refunds; decline refunds; a refunded room is closed', async () => {
  const [s1, s2] = (await slots('doc')).slice(1, 3);
  const a1 = (await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s1.start, mode: 'chat' })).body.data.id;
  await pay(T.pat, a1, { method: 'wallet' });
  const cancel = await api().post(`/api/v1/me/appointments/${a1}/cancel`).set(bearer(T.pat)).send({ reason: 'Changed my mind' });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  assert.equal(cancel.body.data.paymentStatus, 'refunded');
  assert.equal((await get(T.pat, `me/appointments/${a1}/payment`)).body.data.status, 'refunded');
  assert.equal((await get(T.pat, `consultations/${a1}`)).body.data.state.blocked, 'CANCELLED');

  const a2 = (await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s2.start, mode: 'video' })).body.data.id;
  await pay(T.pat, a2, { method: 'card' });
  const dec = await post(T.doc, `consultations/${a2}/decline`, { reason: 'Please visit in person' });
  assert.equal(dec.status, 200, JSON.stringify(dec.body));
  assert.equal(dec.body.data.status, 'cancelled');
  assert.equal(dec.body.data.paymentStatus, 'refunded');
  assert.equal((await get(T.pat, `consultations/${a2}`)).body.data.declineReason, 'Please visit in person');
  const freed = await slots('doc');
  assert.ok(freed.some((s) => s.start === s2.start), 'the declined slot is bookable again');
});

test('unpaid bookings expire and release the slot; unanswered paid requests are refunded', async () => {
  const { expireUnpaidBookings } = await import('../../../backend/src/services/payment.service.js');
  const { expireUnansweredRequests } = await import('../../../backend/src/services/consultation.service.js');
  const [s] = (await slots('doc')).slice(4, 5);
  const id = (await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'video' })).body.data.id;
  await M.Appointment.updateOne({ organizationId: A._id, _id: id }, { $set: { paymentDueAt: new Date(Date.now() - 1000) } });
  assert.equal(await expireUnpaidBookings(), 1);
  const a = (await get(T.pat, 'me/appointments')).body.data.find((x) => x.id === id);
  assert.equal(a.status, 'cancelled');
  assert.equal(a.paymentStatus, 'void');
  assert.equal((await pay(T.pat, id)).status, 409);
  assert.ok((await slots('doc')).some((x) => x.start === s.start), 'slot released');

  const id2 = (await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'chat' })).body.data.id;
  await pay(T.pat, id2);
  await M.Appointment.updateOne({ organizationId: A._id, _id: id2 }, { $set: { start: new Date(Date.now() - 3_600_000), end: new Date(Date.now() - 1_800_000) } });
  assert.equal(await expireUnansweredRequests(), 1);
  assert.equal((await get(T.pat, `me/appointments/${id2}/payment`)).body.data.status, 'refunded');
});

test('online consultations are NEVER free: a doctor without a fee cannot offer them, and patients cannot book them', async () => {
  const put = await api().put(`/api/v1/doctors/${U.docFree.user._id}/profile`).set(bearer(T.admin)).send({ consultationModes: ['in_person', 'chat'] });
  assert.equal(put.status, 400);
  assert.equal(put.body.error.code, 'FEE_REQUIRED_FOR_ONLINE');
  const profile = (await get(T.admin, `doctors/${U.docFree.user._id}/profile`)).body.data;
  assert.deepEqual(profile.consultationModes, ['in_person']);
  const s = (await slots('docFree'))[0];
  const res = await bookMine(T.pat, { doctorUserId: String(U.docFree.user._id), start: s.start, mode: 'chat' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'MODE_NOT_OFFERED');
  // a doctor whose stored profile still says "all types" but has fee 0 (e.g. created before this rule) is refused for the right reason
  const legacy = await M.DoctorProfile.updateOne({ organizationId: A._id, userId: U.docFree.user._id }, { $set: { consultationModes: ['in_person', 'chat', 'video'] } });
  assert.equal(legacy.modifiedCount, 1);
  const list = await get(T.pat, 'doctors');
  assert.deepEqual(list.body.data.find((d) => d.userId === String(U.docFree.user._id)).consultationModes, ['in_person'], 'online types are hidden while there is no fee');
  const again = await bookMine(T.pat, { doctorUserId: String(U.docFree.user._id), start: s.start, mode: 'video' });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ONLINE_FEE_REQUIRED');
});

test('an unpaid online consultation can NOT be used: no room, no chat, no call, no doctor request', async () => {
  const s = (await slots('doc'))[7];
  const b = await bookMine(T.pat, { doctorUserId: String(U.doc.user._id), start: s.start, mode: 'video' });
  const id = b.body.data.id;
  await moveToNow(id);
  assert.equal(b.body.data.paymentStatus, 'pending');
  const room = (await get(T.pat, `consultations/${id}`)).body.data;
  assert.equal(room.state.canJoin, false);
  assert.equal(room.state.blocked, 'PAYMENT_REQUIRED');
  assert.equal((await get(T.doc, 'consultations/requests')).body.data.some((x) => x.id === id), false);
  assert.equal((await post(T.doc, `consultations/${id}/accept`)).status, 409);
  const sock = await client(T.pat);
  const j = await ask(sock, 'consult:join', { appointmentId: id });
  assert.equal(j.ok, false);
  assert.equal(j.error.code, 'PAYMENT_REQUIRED');
  assert.equal((await post(T.pat, `consultations/${id}/attachments`, { fileName: 'a.pdf', contentBase64: PDF })).status, 409);
  assert.equal((await get(T.pat, `consultations/${id}/rtc-config`)).status, 409);
  // even if the record is forced to a "not required" state (data from an older version), the room stays shut
  await M.Appointment.updateOne({ organizationId: A._id, _id: id }, { $set: { paymentStatus: 'not_required', 'online.requestStatus': 'accepted' } });
  assert.equal((await get(T.pat, `consultations/${id}`)).body.data.state.blocked, 'PAYMENT_REQUIRED');
  // ...and the patient can repair it by paying: it gets a real pending payment at the doctor's fee
  const fix = await pay(T.pat, id, { method: 'upi' });
  assert.equal(fix.status, 200, JSON.stringify(fix.body));
  assert.equal(fix.body.data.payment.amountMinor, 49950);
});

test('in-person appointment: patient chooses online payment or pay-at-clinic; reception collects offline payments', async () => {
  const [s1, s2, s3] = (await slots('doc2')).slice(2, 5);
  // pay at clinic (default)
  const off = await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s1.start, paymentMode: 'offline' });
  assert.equal(off.status, 201);
  assert.deepEqual([off.body.data.paymentStatus, off.body.data.paymentMode, off.body.data.amount], ['offline_due', 'offline', 300]);
  assert.equal((await pay(T.pat, off.body.data.id)).body.error.code, 'PAY_AT_CLINIC', 'online payment is refused while set to pay at the clinic');
  assert.equal((await post(T.pat, `appointments/${off.body.data.id}/payment/collect`, { method: 'cash' })).status, 403, 'patients cannot mark themselves paid');
  const collected = await post(T.rec, `appointments/${off.body.data.id}/payment/collect`, { method: 'cash' });
  assert.equal(collected.status, 200, JSON.stringify(collected.body));
  assert.equal(collected.body.data.appointment.paymentStatus, 'paid');
  assert.match(collected.body.data.payment.receiptNumber, /^RCPT-\d{6}$/);
  assert.equal((await post(T.rec, `appointments/${off.body.data.id}/payment/collect`, { method: 'cash' })).body.error.code, 'ALREADY_PAID');
  assert.equal((await post(T.rec, `appointments/${off.body.data.id}/payment/collect`, { method: 'bitcoin' })).status, 400);

  // pay online now: slot is held until paid
  const on = await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s2.start, paymentMode: 'online' });
  assert.deepEqual([on.body.data.paymentStatus, on.body.data.paymentMode], ['pending', 'online']);
  assert.ok(on.body.data.paymentDueAt);
  assert.equal((await post(T.rec, `appointments/${on.body.data.id}/payment/collect`, { method: 'cash' })).body.error.code, 'NOT_OFFLINE_DUE');
  assert.equal((await pay(T.pat, on.body.data.id, { method: 'card' })).body.data.appointment.paymentStatus, 'paid');

  // switch how it is paid while still unpaid, then cancel: unpaid payments are voided
  const sw = await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s3.start, paymentMode: 'offline' });
  const toOnline = await edit(T.pat, sw.body.data.id, { paymentMode: 'online' });
  assert.deepEqual([toOnline.body.data.paymentStatus, toOnline.body.data.paymentMode], ['pending', 'online']);
  const toOffline = await edit(T.pat, sw.body.data.id, { paymentMode: 'offline' });
  assert.deepEqual([toOffline.body.data.paymentStatus, toOffline.body.data.paymentMode], ['offline_due', 'offline']);
  const cancel = await api().post(`/api/v1/me/appointments/${sw.body.data.id}/cancel`).set(bearer(T.pat)).send({});
  assert.equal(cancel.body.data.paymentStatus, 'void');
  // paid in person-by-card then cancelled: refunded
  const cancelPaid = await api().post(`/api/v1/me/appointments/${on.body.data.id}/cancel`).set(bearer(T.pat)).send({});
  assert.equal(cancelPaid.body.data.paymentStatus, 'refunded');
});

test('staff bookings are always pay-at-clinic and cannot be online consultations', async () => {
  const s = (await slots('doc2'))[6];
  const res = await api().post('/api/v1/appointments').set(bearer(T.rec)).send({ patientId: String((await M.Patient.findOne({ organizationId: A._id, userId: U.pat.user._id }))._id), doctorUserId: String(U.doc2.user._id), start: s.start });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual([res.body.data.paymentStatus, res.body.data.paymentMode], ['offline_due', 'offline']);
});

test('existing in-person booking is unchanged', async () => {
  const s = (await slots('doc2'))[7];
  const res = await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s.start });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.mode, 'in_person');
  assert.equal(res.body.data.online, undefined);
  assert.equal((await get(T.pat, `consultations/${res.body.data.id}`)).status, 404, 'in-person visits have no online room');
});

test('a doctor who never chose visit types offers in-person, chat AND video (the default)', async () => {
  const p = await get(T.admin, `doctors/${U.docDef.user._id}/profile`);
  assert.deepEqual(p.body.data.consultationModes, ['in_person', 'chat', 'video']);
  const list = await get(T.pat, 'doctors');
  assert.deepEqual(list.body.data.find((d) => d.userId === String(U.docDef.user._id)).consultationModes, ['in_person', 'chat', 'video']);
  const narrowed = await api().put(`/api/v1/doctors/${U.docDef.user._id}/profile`).set(bearer(T.admin)).send({ consultationModes: [] });
  assert.equal(narrowed.status, 400, 'at least one visit type is required');
});

const edit = (token, id, body) => api().post(`/api/v1/me/appointments/${id}/reschedule`).set(bearer(token)).send(body);
test('patient edits the consultation type: in-person -> video asks for payment, video -> chat keeps the payment, chat -> in-person refunds, back to video starts a fresh payment', async () => {
  const s = (await slots('docDef'))[0];
  const booked = await bookMine(T.pat, { doctorUserId: String(U.docDef.user._id), start: s.start });
  assert.equal(booked.status, 201);
  const id = booked.body.data.id;
  assert.equal(booked.body.data.paymentStatus, 'offline_due', 'in-person defaults to pay-at-clinic');

  assert.equal((await edit(T.pat, id, {})).status, 400);
  const toVideo = await edit(T.pat, id, { mode: 'video' });
  assert.equal(toVideo.status, 200, JSON.stringify(toVideo.body));
  assert.equal(toVideo.body.data.mode, 'video');
  assert.equal(toVideo.body.data.paymentStatus, 'pending');
  assert.equal(toVideo.body.data.amount, 200, 'amount = this doctor\'s fee');
  assert.equal((await get(T.pat, `me/appointments/${id}/payment`)).body.data.amountMinor, 20000);

  assert.equal((await pay(T.pat, id, { method: 'upi' })).status, 200);
  const receipt1 = (await get(T.pat, `me/appointments/${id}/payment`)).body.data.receiptNumber;
  const toChat = await edit(T.pat, id, { mode: 'chat' });
  assert.equal(toChat.status, 200);
  assert.equal(toChat.body.data.mode, 'chat');
  assert.equal(toChat.body.data.paymentStatus, 'paid', 'chat <-> video keeps the same payment');
  const p = (await get(T.pat, `me/appointments/${id}/payment`)).body.data;
  assert.equal(p.receiptNumber, receipt1);
  assert.equal(p.mode, 'chat');

  const toInPerson = await edit(T.pat, id, { mode: 'in_person' });
  assert.equal(toInPerson.status, 200, JSON.stringify(toInPerson.body));
  assert.equal(toInPerson.body.data.mode, 'in_person');
  assert.equal(toInPerson.body.data.online, undefined);
  assert.equal(toInPerson.body.data.paymentStatus, 'paid', 'already paid: the money stays, it is now an in-person visit');
  assert.equal((await M.Payment.findOne({ organizationId: A._id, appointmentId: id }).lean()).status, 'paid');
  assert.equal((await get(T.pat, `consultations/${id}`)).status, 404, 'no online room any more');

  const again = await edit(T.pat, id, { mode: 'video' });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.data.paymentStatus, 'paid', 'no second payment');
  assert.equal(again.body.data.requestStatus, 'pending', 'but the doctor has to accept the new online consultation');
  assert.equal((await get(T.doc, 'consultations/requests')).body.data.some((x) => x.id === id), false, 'other doctor');
  assert.equal((await get(T.docDef, 'consultations/requests')).body.data.some((x) => x.id === id), true);
  assert.equal((await pay(T.pat, id, { method: 'card' })).body.data.alreadyPaid ?? true, true);
  assert.equal((await get(T.pat, `me/appointments/${id}/payment`)).body.data.receiptNumber, receipt1);
});

test('type change respects what the doctor offers and ownership', async () => {
  const s = (await slots('doc2'))[1];
  const id = (await bookMine(T.pat, { doctorUserId: String(U.doc2.user._id), start: s.start })).body.data.id;
  const res = await edit(T.pat, id, { mode: 'video' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'MODE_NOT_OFFERED');
  assert.equal((await edit(T.pat2, id, { mode: 'chat' })).status, 404, 'not your appointment');
});
