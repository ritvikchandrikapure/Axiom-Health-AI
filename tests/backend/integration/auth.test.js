import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { generateSecret, totpAt } from '../../../backend/src/utils/totp.js';
import { hashToken, randomToken } from '../../../backend/src/utils/crypto.js';
import { addDays, zonedDateString } from '../../../backend/src/utils/slots.js';
import { api, bearer, loginAs, makeOrg, makePatient, makeUser, PASSWORD, startTestApp, stopTestApp } from './helpers.js';

let ctx; let org;
const CLIENT = { 'X-Axiom-Client': 'web' };

before(async () => { ctx = await startTestApp(); org = await makeOrg(ctx.models, 'Auth Hospital'); });
after(() => stopTestApp(ctx.db));

const cookieHeader = (setCookie) => (setCookie || []).map((c) => c.split(';')[0]).join('; ');

test('organization registration creates org, admin, branch and membership, then the admin can sign in', async () => {
  const res = await api().post('/api/v1/auth/register/organization').send({
    organizationName: 'Sunrise Clinic', organizationType: 'clinic', country: 'IN', timezone: 'Asia/Kolkata',
    firstName: 'Ravi', lastName: 'Menon', email: 'ravi@sunrise.test', password: 'Sunrise-Clinic-2026', acceptTerms: true,
  });
  assert.equal(res.status, 202);
  const o = await ctx.models.Organization.findOne({ name: 'Sunrise Clinic' });
  assert.ok(o);
  assert.equal(o.status, 'trial');
  assert.equal(await ctx.models.OrganizationBranch.countDocuments({ organizationId: o._id }), 1);
  const m = await ctx.models.Membership.findOne({ organizationId: o._id });
  assert.equal(m.roleKey, 'org_admin');
  const login = await loginAs('ravi@sunrise.test', 'Sunrise-Clinic-2026');
  assert.equal(login.body.portal, 'hospital');
  assert.ok(login.body.permissions.includes('member:invite'));
  assert.equal(login.body.activeOrganization.primaryColor, '#0878C9');

  const updated = await api().patch('/api/v1/organization').set(bearer(login.token)).send({ primaryColor: '#6C4AB6' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.settings.branding.primaryColor, '#6C4AB6');
  const identity = await api().get('/api/v1/auth/me').set(bearer(login.token));
  assert.equal(identity.body.data.activeOrganization.primaryColor, '#6C4AB6');
});

test('solo doctor registration creates a clinic-owner doctor account with doctor and clinic admin access', async () => {
  const res = await api().post('/api/v1/auth/register/organization').send({
    organizationName: 'Dr Mehta Clinic', organizationType: 'clinic', ownerType: 'solo_doctor',
    country: 'IN', timezone: 'Asia/Kolkata', firstName: 'Aarav', lastName: 'Mehta',
    email: 'aarav.solo@clinic.test', password: 'Solo-Doctor-Clinic-2026', acceptTerms: true,
  });
  assert.equal(res.status, 202);

  const organization = await ctx.models.Organization.findOne({ name: 'Dr Mehta Clinic' });
  const membership = await ctx.models.Membership.findOne({ organizationId: organization._id });
  assert.equal(membership.roleKey, 'clinic_owner_doctor');
  const login = await loginAs('aarav.solo@clinic.test', 'Solo-Doctor-Clinic-2026');
  assert.equal(login.body.portal, 'doctor');
  for (const permission of ['clinical:sign', 'appointment:manage', 'organization:update', 'member:invite', 'role:assign_any']) {
    assert.ok(login.body.permissions.includes(permission), `missing ${permission}`);
  }
  assert.equal((await api().get('/api/v1/organization').set(bearer(login.token))).status, 200);
  assert.equal((await api().get('/api/v1/organization/members').set(bearer(login.token))).status, 200);
  const schedule = await api().put(`/api/v1/doctors/${membership.userId}/profile`).set(bearer(login.token)).send({
    slotMinutes: 30, weeklyAvailability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
  });
  assert.equal(schedule.status, 200, JSON.stringify(schedule.body));
  const deletion = await api().delete('/api/v1/auth/account').set(bearer(login.token)).send({ password: 'Solo-Doctor-Clinic-2026' });
  assert.equal(deletion.status, 409);
  assert.equal(deletion.body.error.code, 'LAST_ORG_ADMIN');
});

test('registration with an existing email is indistinguishable from success (no enumeration)', async () => {
  const body = { organizationName: 'Dupe Clinic', organizationType: 'clinic', country: 'IN', timezone: 'Asia/Kolkata', firstName: 'R', lastName: 'M', email: 'ravi@sunrise.test', password: 'Sunrise-Clinic-2026', acceptTerms: true };
  const res = await api().post('/api/v1/auth/register/organization').send(body);
  assert.equal(res.status, 202);
  assert.equal(await ctx.models.Organization.countDocuments({ name: 'Dupe Clinic' }), 0);
});

test('weak passwords and missing terms are rejected', async () => {
  const base = { organizationName: 'Weak Org', organizationType: 'clinic', country: 'IN', timezone: 'Asia/Kolkata', firstName: 'A', lastName: 'B', email: 'weak@x.test', acceptTerms: true };
  assert.equal((await api().post('/api/v1/auth/register/organization').send({ ...base, password: 'short' })).status, 400);
  assert.equal((await api().post('/api/v1/auth/register/organization').send({ ...base, password: 'Strong-Enough-2026', acceptTerms: false })).status, 400);
  assert.equal((await api().post('/api/v1/auth/register/organization').send({ ...base, organizationType: 'hospital', ownerType: 'solo_doctor', password: 'Strong-Enough-2026' })).status, 400);
});

test('patient self-registration links a user, membership and patient record to the organization', async () => {
  const res = await api().post('/api/v1/auth/register/patient').send({
    organizationSlug: org.slug, firstName: 'Nina', lastName: 'Shah', email: 'nina@patients.test', dateOfBirth: '1992-04-04', gender: 'female', password: 'Patient-Pass-2026', acceptTerms: true,
  });
  assert.equal(res.status, 202);
  const login = await loginAs('nina@patients.test', 'Patient-Pass-2026');
  assert.equal(login.body.portal, 'patient');
  const profile = await api().get('/api/v1/patients/me').set(bearer(login.token));
  assert.equal(profile.status, 200);
  assert.match(profile.body.data.mrn, /^P-\d{6}$/);
});

test('standalone patient can sign in and join a clinic later', async () => {
  const registration = await api().post('/api/v1/auth/register/patient').send({
    firstName: 'Asha', lastName: 'Rao', email: 'asha.standalone@patients.test',
    password: 'Standalone-Patient-2026', acceptTerms: true,
  });
  assert.equal(registration.status, 202);

  const session = await loginAs('asha.standalone@patients.test', 'Standalone-Patient-2026');
  assert.equal(session.body.portal, 'patient');
  assert.equal(session.body.activeOrganization, null);
  const tenantData = await api().get('/api/v1/patients/me').set(bearer(session.token));
  assert.equal(tenantData.status, 403, 'standalone accounts have no tenant data access');

  const directory = await api().get('/api/v1/auth/booking-organizations').set(bearer(session.token));
  assert.equal(directory.status, 200);
  assert.ok(directory.body.data.some(row => row.id === String(org._id)));
  assert.equal(await ctx.models.Patient.countDocuments({ organizationId: org._id, email: 'asha.standalone@patients.test' }), 0, 'browsing does not create a patient record');
  const noConsent = await api().post('/api/v1/auth/booking-context').set(bearer(session.token)).send({ organizationId: String(org._id), consent: false });
  assert.equal(noConsent.status, 400);
  const joined = await api().post('/api/v1/auth/booking-context').set(bearer(session.token)).send({ organizationId: String(org._id), consent: true });
  assert.equal(joined.status, 200);
  assert.equal(joined.body.data.activeOrganization.id, String(org._id));
  assert.equal(joined.body.data.roleKey, 'patient');

  const patient = await ctx.models.Patient.findOne({ organizationId: org._id, email: 'asha.standalone@patients.test' });
  assert.ok(patient);
  assert.match(patient.mrn, /^P-\d{6}$/);
  assert.equal(patient.dateOfBirth, undefined);
  const profile = await api().get('/api/v1/patients/me').set(bearer(joined.body.data.accessToken));
  assert.equal(profile.status, 200);
  assert.equal(profile.body.data.dateOfBirth, undefined);
  const savedDob = await api().patch('/api/v1/patients/me').set(bearer(joined.body.data.accessToken)).send({ dateOfBirth: '1990-04-04' });
  assert.equal(savedDob.status, 200, JSON.stringify(savedDob.body));
  const immutableDob = await api().patch('/api/v1/patients/me').set(bearer(joined.body.data.accessToken)).send({ dateOfBirth: '1990-04-05' });
  assert.equal(immutableDob.status, 409);
  assert.equal(immutableDob.body.error.code, 'DOB_ALREADY_SET');
});

test('a linked patient can find another clinic, join it, and book within its doctor schedule', async () => {
  const secondOrg = await makeOrg(ctx.models, 'Second Care Clinic');
  await ctx.models.Organization.updateOne({ _id: secondOrg._id }, { $set: { type: 'clinic', address: { line1: 'Main Road', city: 'Nagpur', state: 'Maharashtra', postalCode: '440001' } } });
  await makeUser(ctx.models, { org: secondOrg, email: 'admin@second-care.test', roleKey: 'org_admin' });
  const doctor = await makeUser(ctx.models, { org: secondOrg, email: 'doctor@second-care.test', roleKey: 'doctor' });
  const adminToken = (await loginAs('admin@second-care.test')).token;
  const linkedPatient = await makeUser(ctx.models, {
    org, email: 'kavya.crossclinic@patients.test', roleKey: 'patient', firstName: 'Kavya', lastName: 'Patient',
  });
  await makePatient(ctx.models, org, 'Kavya', 'Patient', {
    userId: linkedPatient.user._id, email: 'kavya.crossclinic@patients.test', dateOfBirth: '1991-08-12', gender: 'female',
  });
  const patientSession = await loginAs('kavya.crossclinic@patients.test');
  assert.equal(patientSession.body.roleKey, 'patient');
  assert.ok(patientSession.body.permissions.includes('self:appointments:manage'));

  const directory = await api().get('/api/v1/auth/booking-organizations').set(bearer(patientSession.token));
  assert.equal(directory.status, 200);
  assert.ok(directory.body.data.some((item) => item.slug === org.slug));
  assert.ok(directory.body.data.some((item) => item.slug === secondOrg.slug && item.type === 'clinic'));
  const search = await api().get('/api/v1/auth/booking-organizations').query({ search: 'Second Care' }).set(bearer(patientSession.token));
  assert.deepEqual(search.body.data.map((item) => item.slug), [secondOrg.slug]);
  assert.equal((await api().get('/api/v1/auth/booking-organizations').set(bearer(adminToken))).status, 403);

  const schedule = await api().put(`/api/v1/doctors/${doctor.user._id}/profile`).set(bearer(adminToken)).send({
    slotMinutes: 30, weeklyAvailability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
  });
  assert.equal(schedule.status, 200);
  const filtered = await api().get('/api/v1/auth/booking-organizations').query({ city: 'Nagpur', type: 'clinic', limit: 1 }).set(bearer(patientSession.token));
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.data[0].address.line1, 'Main Road');
  assert.ok(filtered.body.data[0].consultationModes.includes('in_person'));
  assert.equal(filtered.body.data[0].contactEmail, undefined);
  assert.equal(filtered.body.meta.limit, 1);
  assert.equal((await api().post('/api/v1/auth/booking-context').set(bearer(adminToken)).send({ organizationId: String(secondOrg._id), consent: true })).status, 403);
  const joined = await api().post('/api/v1/auth/booking-context').set(bearer(patientSession.token)).send({ organizationId: String(secondOrg._id), consent: true });
  assert.equal(joined.status, 200);
  assert.equal(joined.body.data.activeOrganization.id, String(secondOrg._id));

  const date = addDays(zonedDateString(new Date(), 'Asia/Kolkata'), 1);
  const slots = await api().get(`/api/v1/doctors/${doctor.user._id}/slots`).query({ date }).set(bearer(joined.body.data.accessToken));
  assert.equal(slots.status, 200);
  assert.ok(slots.body.data.slots.length > 0);
  const booking = await api().post('/api/v1/me/appointments').set(bearer(joined.body.data.accessToken)).send({
    doctorUserId: String(doctor.user._id), start: slots.body.data.slots[0].start,
  });
  assert.equal(booking.status, 201, JSON.stringify(booking.body));
  assert.equal(await ctx.models.Appointment.countDocuments({ organizationId: secondOrg._id, patientId: booking.body.data.patientId }), 1);

  const originalPatient = await ctx.models.Patient.findOne({ organizationId: org._id, email: 'kavya.crossclinic@patients.test' });
  const secondPatient = await ctx.models.Patient.findOne({ organizationId: secondOrg._id, email: 'kavya.crossclinic@patients.test' });
  assert.ok(originalPatient && secondPatient);
  assert.notEqual(String(originalPatient._id), String(secondPatient._id));
  assert.equal(secondPatient.dateOfBirth, undefined);
  assert.equal(secondPatient.gender, 'unknown');
});

test('patient and doctor can deactivate accounts and sign in within 30 days to cancel deletion', async () => {
  const patientRegistration = await api().post('/api/v1/auth/register/patient').send({
    firstName: 'Mira', lastName: 'Kapoor', email: 'mira.deletion@patients.test',
    password: 'Patient-Deletion-2026', acceptTerms: true,
  });
  assert.equal(patientRegistration.status, 202);
  const patient = await loginAs('mira.deletion@patients.test', 'Patient-Deletion-2026');
  const wrongPassword = await api().delete('/api/v1/auth/account').set(bearer(patient.token)).send({ password: 'Wrong-Password-1' });
  assert.equal(wrongPassword.status, 401);
  const patientRequest = await api().delete('/api/v1/auth/account').set(bearer(patient.token)).send({ password: 'Patient-Deletion-2026' });
  assert.equal(patientRequest.status, 202);
  assert.ok(new Date(patientRequest.body.data.deletionScheduledAt) > new Date(Date.now() + 29 * 24 * 60 * 60 * 1000));
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(patient.token))).status, 401);
  const restoredPatient = await loginAs('mira.deletion@patients.test', 'Patient-Deletion-2026');
  assert.equal(restoredPatient.body.accountReactivated, true);

  const { user: doctor } = await makeUser(ctx.models, { org, email: 'doctor.deletion@clinic.test', roleKey: 'doctor' });
  await ctx.models.DoctorProfile.create({ organizationId: org._id, userId: doctor._id, acceptingAppointments: true });
  const doctorSession = await loginAs('doctor.deletion@clinic.test');
  const doctorRequest = await api().delete('/api/v1/auth/account').set(bearer(doctorSession.token)).send({ password: PASSWORD });
  assert.equal(doctorRequest.status, 202);
  const suspendedMembership = await ctx.models.Membership.findOne({ organizationId: org._id, userId: doctor._id });
  assert.equal(suspendedMembership.status, 'suspended');
  assert.equal((await ctx.models.DoctorProfile.findOne({ organizationId: org._id, userId: doctor._id })).acceptingAppointments, false);

  const restoredDoctor = await loginAs('doctor.deletion@clinic.test');
  assert.equal(restoredDoctor.body.accountReactivated, true);
  assert.equal((await ctx.models.Membership.findOne({ organizationId: org._id, userId: doctor._id })).status, 'active');
  assert.equal((await ctx.models.DoctorProfile.findOne({ organizationId: org._id, userId: doctor._id })).acceptingAppointments, true);
});

test('expired account deletion removes login data but preserves clinic records and audit history', async () => {
  const registration = await api().post('/api/v1/auth/register/patient').send({
    organizationSlug: org.slug, firstName: 'Tara', lastName: 'Mehta', email: 'tara.purge@patients.test',
    dateOfBirth: '1988-03-10', gender: 'female', password: 'Patient-Purge-2026', acceptTerms: true,
  });
  assert.equal(registration.status, 202);
  await loginAs('tara.purge@patients.test', 'Patient-Purge-2026');
  const patientUser = await ctx.models.User.findOne({ email: 'tara.purge@patients.test' });
  await ctx.models.AuditLog.create({
    organizationId: org._id, actorUserId: patientUser._id, action: 'patient.record.viewed', category: 'phi',
  });
  const oldDate = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  await ctx.models.User.updateOne({ _id: patientUser._id }, { $set: { deletionRequestedAt: oldDate, deletionScheduledAt: oldDate } });

  const { user: doctor } = await makeUser(ctx.models, { org, email: 'doctor.purge@clinic.test', roleKey: 'doctor' });
  await ctx.models.DoctorProfile.create({ organizationId: org._id, userId: doctor._id, acceptingAppointments: true });
  await loginAs('doctor.purge@clinic.test');
  await ctx.models.User.updateOne({ _id: doctor._id }, { $set: { deletionRequestedAt: oldDate, deletionScheduledAt: oldDate } });

  const { purgeExpiredAccountDeletions } = await import('../../../backend/src/services/accountDeletion.service.js');
  assert.deepEqual(await purgeExpiredAccountDeletions(), { purged: 2, failed: 0 });

  const deletedPatientUser = await ctx.models.User.findById(patientUser._id);
  assert.equal(deletedPatientUser.status, 'deleted');
  assert.match(deletedPatientUser.email, /@deleted\.invalid$/);
  assert.equal(deletedPatientUser.firstName, 'Deleted');
  const retainedPatient = await ctx.models.Patient.findOne({ organizationId: org._id, userId: patientUser._id });
  assert.equal(retainedPatient.email, 'tara.purge@patients.test');
  assert.ok(await ctx.models.AuditLog.findOne({ organizationId: org._id, actorUserId: patientUser._id, action: 'patient.record.viewed' }));
  assert.equal(await ctx.models.Session.countDocuments({ userId: patientUser._id }), 0);
  assert.equal(await ctx.models.LoginHistory.countDocuments({ userId: patientUser._id }), 0);
  assert.equal(await ctx.models.DoctorProfile.countDocuments({ organizationId: org._id, userId: doctor._id }), 0);
  assert.equal((await ctx.models.Membership.findOne({ organizationId: org._id, userId: doctor._id })).status, 'suspended');
  assert.equal((await api().post('/api/v1/auth/login').send({ email: 'tara.purge@patients.test', password: 'Patient-Purge-2026' })).status, 401);
});

test('all signed-in roles can update account name and email; email switches immediately and requires verification', async () => {
  const { user } = await makeUser(ctx.models, { org, email: 'profile.admin@clinic.test', roleKey: 'org_admin' });
  const session = await loginAs('profile.admin@clinic.test');
  const otherSession = await loginAs('profile.admin@clinic.test');
  const duplicate = await makeUser(ctx.models, { org, email: 'profile.taken@clinic.test', roleKey: 'nurse' });

  const nameUpdate = await api().patch('/api/v1/auth/profile').set(bearer(session.token)).send({
    firstName: 'Updated', lastName: 'Admin', email: 'profile.admin@clinic.test',
  });
  assert.equal(nameUpdate.status, 200);
  assert.equal(nameUpdate.body.data.user.firstName, 'Updated');

  const wrongPassword = await api().patch('/api/v1/auth/profile').set(bearer(session.token)).send({
    firstName: 'Updated', lastName: 'Admin', email: 'new.profile@clinic.test', currentPassword: 'Wrong-Password-1',
  });
  assert.equal(wrongPassword.status, 401);
  const takenEmail = await api().patch('/api/v1/auth/profile').set(bearer(session.token)).send({
    firstName: 'Updated', lastName: 'Admin', email: duplicate.user.email, currentPassword: PASSWORD,
  });
  assert.equal(takenEmail.status, 409);

  const changed = await api().patch('/api/v1/auth/profile').set(bearer(session.token)).send({
    firstName: 'Updated', lastName: 'Admin', email: 'new.profile@clinic.test', currentPassword: PASSWORD,
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.user.email, 'new.profile@clinic.test');
  assert.equal(changed.body.data.user.emailVerified, false);
  assert.ok(changed.body.data.accessToken);
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(otherSession.token))).status, 401);
  assert.equal((await api().post('/api/v1/auth/resend-verification').send({ email: 'new.profile@clinic.test' })).status, 202);

  const verificationToken = randomToken(32);
  await ctx.models.User.updateOne({ _id: user._id }, {
    $set: { emailVerificationTokenHash: hashToken(verificationToken), emailVerificationExpires: new Date(Date.now() + 60_000) },
  });
  assert.equal((await api().post('/api/v1/auth/verify-email').send({ token: verificationToken })).status, 200);
  const identity = await api().get('/api/v1/auth/me').set(bearer(changed.body.data.accessToken));
  assert.equal(identity.body.data.user.emailVerified, true);
});

test('patient account name/email edits do not rewrite the clinic-owned patient chart', async () => {
  const registration = await api().post('/api/v1/auth/register/patient').send({
    organizationSlug: org.slug, firstName: 'Nisha', lastName: 'Patel', email: 'patient.profile@patients.test',
    dateOfBirth: '1993-07-14', gender: 'female', password: 'Patient-Profile-2026', acceptTerms: true,
  });
  assert.equal(registration.status, 202);
  const session = await loginAs('patient.profile@patients.test', 'Patient-Profile-2026');
  const changed = await api().patch('/api/v1/auth/profile').set(bearer(session.token)).send({
    firstName: 'Nisha Account', lastName: 'Patel', email: 'patient.profile.new@patients.test', currentPassword: 'Patient-Profile-2026',
  });
  assert.equal(changed.status, 200);
  const patient = await ctx.models.Patient.findOne({ organizationId: org._id, email: 'patient.profile@patients.test' });
  assert.equal(patient.firstName, 'Nisha');
  assert.equal(patient.email, 'patient.profile@patients.test');
});

test('wrong password gives a generic error; repeated failures lock the account', async () => {
  await makeUser(ctx.models, { org, email: 'lock@auth.test', roleKey: 'doctor' });
  const wrong = await api().post('/api/v1/auth/login').send({ email: 'lock@auth.test', password: 'Wrong-Password-1' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
  const unknown = await api().post('/api/v1/auth/login').send({ email: 'nobody@auth.test', password: 'Wrong-Password-1' });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error.message, wrong.body.error.message, 'unknown email and wrong password look identical');
  await api().post('/api/v1/auth/login').send({ email: 'lock@auth.test', password: 'Wrong-Password-2' });
  await api().post('/api/v1/auth/login').send({ email: 'lock@auth.test', password: 'Wrong-Password-3' });
  const locked = await api().post('/api/v1/auth/login').send({ email: 'lock@auth.test', password: PASSWORD });
  assert.equal(locked.status, 423);
});

test('refresh token rotates; the old token is dead; replaying it revokes the session', async () => {
  await makeUser(ctx.models, { org, email: 'rot@auth.test', roleKey: 'nurse' });
  const first = await loginAs('rot@auth.test');
  const c1 = cookieHeader(first.cookies);
  assert.ok(c1.startsWith('axiom_rt='));
  assert.match(first.cookies.join(';'), /HttpOnly/i);
  assert.match(first.cookies.join(';'), /SameSite=Strict/i);

  const noHeader = await api().post('/api/v1/auth/refresh').set('Cookie', c1);
  assert.equal(noHeader.status, 400, 'CSRF header required');

  const r1 = await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', c1);
  assert.equal(r1.status, 200);
  assert.ok(r1.body.data.accessToken);
  assert.ok(!JSON.stringify(r1.body).includes('refreshToken'), 'refresh token never appears in a body');
  const c2 = cookieHeader(r1.headers['set-cookie']);
  assert.notEqual(c1, c2);

  // Wait past the benign-race grace window, then replay the OLD token: theft signal.
  await ctx.models.Session.updateMany({ userId: (await ctx.models.User.findOne({ email: 'rot@auth.test' }))._id }, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });
  const replay = await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', c1);
  assert.equal(replay.status, 401);
  const afterReplay = await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', c2);
  assert.equal(afterReplay.status, 401, 'the legitimate token is also dead: whole session revoked');
});

test('logout revokes the session; the access token stops working', async () => {
  await makeUser(ctx.models, { org, email: 'out@auth.test', roleKey: 'nurse' });
  const s = await loginAs('out@auth.test');
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(s.token))).status, 200);
  await api().post('/api/v1/auth/logout').set(CLIENT).set('Cookie', cookieHeader(s.cookies));
  const me = await api().get('/api/v1/auth/me').set(bearer(s.token));
  assert.equal(me.status, 401);
});

test('MFA: setup, enable, login requires a code, a code cannot be replayed, backup codes work once', async () => {
  await makeUser(ctx.models, { org, email: 'mfa@auth.test', roleKey: 'doctor' });
  const { token } = await loginAs('mfa@auth.test');
  const setup = await api().post('/api/v1/auth/mfa/setup').set(bearer(token));
  assert.equal(setup.status, 200);
  const secret = setup.body.data.secret;
  assert.equal((await api().post('/api/v1/auth/mfa/enable').set(bearer(token)).send({ code: '000000' })).status, 400);
  const enable = await api().post('/api/v1/auth/mfa/enable').set(bearer(token)).send({ code: totpAt(secret, Date.now()) });
  assert.equal(enable.status, 200);
  const backup = enable.body.data.backupCodes;
  assert.equal(backup.length, 10);

  const step1 = await api().post('/api/v1/auth/login').send({ email: 'mfa@auth.test', password: PASSWORD });
  assert.equal(step1.status, 200);
  assert.equal(step1.body.data.mfaRequired, true);
  assert.ok(!step1.body.data.accessToken);

  const next = totpAt(secret, Date.now() + 30_000); // next step: the enable step is already consumed
  const step2 = await api().post('/api/v1/auth/mfa/login').send({ mfaToken: step1.body.data.mfaToken, code: next });
  assert.equal(step2.status, 200);
  assert.ok(step2.body.data.accessToken);

  const again = await api().post('/api/v1/auth/login').send({ email: 'mfa@auth.test', password: PASSWORD });
  const replay = await api().post('/api/v1/auth/mfa/login').send({ mfaToken: again.body.data.mfaToken, code: next });
  assert.equal(replay.status, 401, 'same TOTP step cannot be reused');

  const viaBackup = await api().post('/api/v1/auth/mfa/login').send({ mfaToken: again.body.data.mfaToken, code: backup[0] });
  assert.equal(viaBackup.status, 200);
  const again2 = await api().post('/api/v1/auth/login').send({ email: 'mfa@auth.test', password: PASSWORD });
  const reuseBackup = await api().post('/api/v1/auth/mfa/login').send({ mfaToken: again2.body.data.mfaToken, code: backup[0] });
  assert.equal(reuseBackup.status, 401, 'backup code is single-use');
});

test('an MFA-step token cannot be used as an access token', async () => {
  const mfaUser = await ctx.models.User.findOne({ email: 'mfa@auth.test' });
  const { getTokens } = await import('../../../backend/src/services/tokenService.js');
  const mfaToken = getTokens().sign({ sub: String(mfaUser._id) }, { use: 'mfa', ttlSeconds: 300 });
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(mfaToken))).status, 401);
});

test('password reset: token works once, revokes all sessions, old password stops working', async () => {
  const { user } = await makeUser(ctx.models, { org, email: 'reset@auth.test', roleKey: 'nurse' });
  const s = await loginAs('reset@auth.test');
  assert.equal((await api().post('/api/v1/auth/forgot-password').send({ email: 'reset@auth.test' })).status, 202);
  assert.equal((await api().post('/api/v1/auth/forgot-password').send({ email: 'ghost@auth.test' })).status, 202, 'same answer for unknown email');
  // Tokens are emailed, so plant a known one the same way the service stores it (SHA-256 hash).
  const { hashToken } = await import('../../../backend/src/utils/crypto.js');
  const raw = 'r'.repeat(43);
  await ctx.models.User.updateOne({ _id: user._id }, { $set: { passwordResetTokenHash: hashToken(raw), passwordResetExpires: new Date(Date.now() + 60_000) } });
  assert.equal((await api().post('/api/v1/auth/reset-password').send({ token: raw, password: 'weak' })).status, 400);
  assert.equal((await api().post('/api/v1/auth/reset-password').send({ token: raw, password: 'Brand-New-Password-9' })).status, 200);
  assert.equal((await api().post('/api/v1/auth/reset-password').send({ token: raw, password: 'Another-Password-10' })).status, 400, 'single use');
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(s.token))).status, 401, 'existing sessions revoked');
  assert.equal((await api().post('/api/v1/auth/login').send({ email: 'reset@auth.test', password: PASSWORD })).status, 401);
  assert.equal((await api().post('/api/v1/auth/login').send({ email: 'reset@auth.test', password: 'Brand-New-Password-9' })).status, 200);
});

test('organization switching re-validates membership and issues a token for the new tenant only', async () => {
  const other = await makeOrg(ctx.models, 'Second Hospital');
  const { user } = await makeUser(ctx.models, { org, email: 'multi@auth.test', roleKey: 'nurse' });
  await ctx.models.Membership.create({ organizationId: other._id, userId: user._id, roleKey: 'doctor', status: 'active' });
  const stranger = await makeOrg(ctx.models, 'Unrelated Hospital');
  const s = await loginAs('multi@auth.test');
  assert.equal(s.body.memberships.length, 2);
  const denied = await api().post('/api/v1/auth/switch-organization').set(bearer(s.token)).send({ organizationId: String(stranger._id) });
  assert.equal(denied.status, 403);
  const ok = await api().post('/api/v1/auth/switch-organization').set(bearer(s.token)).send({ organizationId: String(other._id) });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.roleKey, 'doctor');
  assert.equal(ok.body.data.portal, 'doctor');
  const me = await api().get('/api/v1/auth/me').set(bearer(ok.body.data.accessToken));
  assert.equal(me.body.data.activeOrganization.id, String(other._id));
});

test('sessions can be listed and only the owner can revoke them', async () => {
  await makeUser(ctx.models, { org, email: 'sess@auth.test', roleKey: 'nurse' });
  await makeUser(ctx.models, { org, email: 'sess2@auth.test', roleKey: 'nurse' });
  const a = await loginAs('sess@auth.test');
  const b = await loginAs('sess2@auth.test');
  const list = await api().get('/api/v1/auth/sessions').set(bearer(a.token));
  assert.equal(list.status, 200);
  assert.ok(list.body.data.some((x) => x.current));
  const bSession = (await api().get('/api/v1/auth/sessions').set(bearer(b.token))).body.data[0].id;
  assert.equal((await api().delete(`/api/v1/auth/sessions/${bSession}`).set(bearer(a.token))).status, 404, "cannot revoke someone else's session");
});

test('suspended users cannot sign in, even with the right password', async () => {
  const { user } = await makeUser(ctx.models, { org, email: 'susp@auth.test', roleKey: 'nurse' });
  await ctx.models.User.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
  const res = await api().post('/api/v1/auth/login').send({ email: 'susp@auth.test', password: PASSWORD });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'ACCOUNT_SUSPENDED');
});

test('health endpoints respond; unknown routes return the standard error envelope', async () => {
  assert.equal((await api().get('/api/v1/health')).status, 200);
  assert.equal((await api().get('/api/v1/health/ready')).status, 200);
  const nf = await api().get('/api/v1/nope');
  assert.equal(nf.status, 404);
  assert.equal(nf.body.success, false);
  assert.ok(nf.body.error.requestId);
});

test('hospital type correction and hospital doctor eligibility stay consistent with direct booking', async () => {
  const hospital = await makeOrg(ctx.models, 'Directory Test Hospital');
  await ctx.models.Organization.updateOne({_id:hospital._id}, {$set:{type:'clinic'}});
  await makeUser(ctx.models,{org:hospital,email:'hospital-fix-admin@directory.test',roleKey:'org_admin'});
  const doctor = await makeUser(ctx.models,{org:hospital,email:'hospital-fix-doctor@directory.test',roleKey:'doctor'});
  const admin = await loginAs('hospital-fix-admin@directory.test');
  const updated = await api().patch('/api/v1/organization').set(bearer(admin.token)).send({type:'hospital'});
  assert.equal(updated.status,200);
  assert.equal(updated.body.data.type,'hospital');
  const schedule = await api().put(`/api/v1/doctors/${doctor.user._id}/profile`).set(bearer(admin.token)).send({acceptingAppointments:true,slotMinutes:15,consultationModes:['in_person'],weeklyAvailability:[0,1,2,3,4,5,6].map(day=>({day,start:'09:00',end:'12:00'}))});
  assert.equal(schedule.status,200,JSON.stringify(schedule.body));
  // A legacy profile may not store fields that have schema defaults.
  await ctx.models.DoctorProfile.updateOne({organizationId:hospital._id,userId:doctor.user._id},{$unset:{acceptingAppointments:'',slotMinutes:''}});
  await ctx.models.User.updateOne({_id:doctor.user._id},{$set:{status:'pending_verification'}}); // test environment allows unverified logins
  const person = await makeUser(ctx.models,{org,email:'hospital-fix-patient@directory.test',roleKey:'patient'});
  await makePatient(ctx.models,org,'Test','Patient',{userId:person.user._id});
  const patient = await loginAs('hospital-fix-patient@directory.test');
  const list = () => api().get('/api/v1/auth/booking-organizations').query({search:'Directory Test Hospital',type:'hospital'}).set(bearer(patient.token));
  const directory = await list();
  assert.equal(directory.status,200);
  assert.equal(directory.body.data[0].type,'hospital');
  assert.equal(directory.body.data[0].bookableDoctorCount,1);
  const joined = await api().post('/api/v1/auth/booking-context').set(bearer(patient.token)).send({organizationId:String(hospital._id),consent:true});
  assert.equal(joined.status,200);
  const token=joined.body.data.accessToken;
  const doctors = await api().get('/api/v1/doctors').set(bearer(token));
  assert.equal(doctors.body.data[0].bookingStatus,'bookable');
  const date = addDays(zonedDateString(new Date(),'Asia/Kolkata'),1);
  const slots = await api().get(`/api/v1/doctors/${doctor.user._id}/slots`).query({date}).set(bearer(token));
  assert.equal(slots.status,200);
  const booking = await api().post('/api/v1/me/appointments').set(bearer(token)).send({doctorUserId:String(doctor.user._id),start:slots.body.data.slots.find(s=>s.available).start});
  assert.equal(booking.status,201,JSON.stringify(booking.body));
  await ctx.models.User.updateOne({_id:doctor.user._id},{$set:{status:'invited'}});
  const unavailable = await api().get('/api/v1/auth/booking-organizations').query({search:'Directory Test Hospital'}).set(bearer(token));
  assert.equal(unavailable.body.data[0].bookableDoctorCount,0);
  const blocked = await api().get(`/api/v1/doctors/${doctor.user._id}/slots`).query({date}).set(bearer(token));
  assert.equal(blocked.status,409);
});


test('local recovery restores Super Admin login, revokes old sessions and protects clinic accounts', async () => {
  const run = promisify(execFile);
  const backend = fileURLToPath(new URL('../../../backend/', import.meta.url));
  const email = 'superadmin@recovery.test';
  const originalPassword = 'Initial-Recovery-2026';
  const newPassword = 'Replace-Recovery-2026';
  const recover = (address, password) => run(process.execPath, ['src/scripts/recoverSuperAdmin.js'], {
    cwd: backend,
    env: { ...process.env, SUPER_ADMIN_EMAIL: address, SUPER_ADMIN_PASSWORD: password },
  });

  assert.match((await recover(email, originalPassword)).stdout, /Super Admin created/);
  const oldLogin = await loginAs(email, originalPassword);
  assert.equal(oldLogin.body.portal, 'super-admin');
  const admin = await ctx.models.User.findOne({ email });
  await ctx.models.User.updateOne({ _id: admin._id }, {
    $set: { failedLoginCount: 20, lockUntil: new Date(Date.now() + 60_000) },
  });
  const recovery = await recover(email, newPassword);
  assert.match(recovery.stdout, /password reset/);
  assert.equal(recovery.stdout.includes(newPassword), false);
  assert.equal((await api().get('/api/v1/auth/me').set(bearer(oldLogin.token))).status, 401);
  const refresh = await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', cookieHeader(oldLogin.cookies));
  assert.equal(refresh.status, 401);

  const login = await loginAs(email, newPassword);
  assert.equal(login.body.portal, 'super-admin');
  assert.equal(login.body.user.id, String(admin._id));
  assert.equal((await api().post('/api/v1/auth/login').send({ email, password: originalPassword })).status, 401);

  const otherEmail = 'recovery-clinic-admin@clinic.test';
  const { user: clinicAdmin } = await makeUser(ctx.models, { org, email: otherEmail, roleKey: 'org_admin' });
  await assert.rejects(recover(otherEmail, newPassword), /different account type/);
  assert.equal((await loginAs(otherEmail)).body.user.id, String(clinicAdmin._id));
  await assert.rejects(recover('absent@recovery.test', newPassword), /already exists/);

  const secret = generateSecret();
  const { encryptField } = await import('../../../backend/src/utils/crypto.js');
  await ctx.models.User.updateOne({ _id: admin._id }, {
    $set: { 'mfa.enabled': true, 'mfa.secretEnc': encryptField(secret, process.env.FIELD_ENCRYPTION_KEY) },
  });
  await recover(email, 'Fresh-Recovery-2026');
  const mfa = await api().post('/api/v1/auth/login').send({ email, password: 'Fresh-Recovery-2026' });
  assert.equal(mfa.body.data.mfaRequired, true);
  assert.equal(mfa.body.data.accessToken, undefined);
});
