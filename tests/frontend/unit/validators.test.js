import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runSchema, loginSchema, registerOrgSchema, registerPatientSchema, resetSchema, patientSchema, inviteSchema, roleSchema,
  orgSettingsSchema, suspendSchema, passwordRules, password, changePasswordSchema, joinOrganizationSchema,
} from '../../../frontend/src/lib/validators.js';
import { checkPasswordPolicy } from '../../../backend/src/utils/password.js';
import { ageFrom, roleLabel, fullName, initials, parseUserAgent, toDateInput } from '../../../frontend/src/lib/format.js';
import { hasPermission, hasAny } from '../../../frontend/src/lib/permissions.js';

test('login: normalises email and requires both fields', () => {
  const ok = runSchema(loginSchema, { email: '  Ana@Example.COM ', password: 'x' });
  assert.equal(ok.values.email, 'ana@example.com');
  const bad = runSchema(loginSchema, { email: 'nope', password: '' });
  assert.ok(bad.errors.email); assert.ok(bad.errors.password);
});

test('runSchema returns only the first message per field', () => {
  const { errors } = runSchema(registerOrgSchema, { organizationName: '', organizationType: 'hospital', firstName: '', lastName: '', email: '', password: '', acceptTerms: false });
  for (const k of ['organizationName', 'firstName', 'lastName', 'email', 'password', 'acceptTerms']) assert.equal(typeof errors[k], 'string', k);
});

test('solo doctor registration is only valid for a clinic', () => {
  const input = {
    organizationName: 'My Clinic', organizationType: 'hospital', ownerType: 'solo_doctor',
    firstName: 'Aarav', lastName: 'Mehta', email: 'doctor@example.test',
    password: 'Clinic-Doctor-2026', acceptTerms: true,
  };
  assert.ok(runSchema(registerOrgSchema, input).errors.ownerType);
  const valid = runSchema(registerOrgSchema, { ...input, organizationType: 'clinic' });
  assert.equal(valid.errors, null);
  assert.equal(valid.values.ownerType, 'solo_doctor');
});

test('client password rules agree with the backend policy on a broad sample (no false accepts / rejects)', () => {
  const samples = [
    'Str0ng-enough-pass', 'short1A', 'alllowercase1234', 'ALLUPPERCASE1234', 'NoDigitsInHereAtAll', 'A1b'.repeat(50),
    'Correct-Horse-9x', 'password1234', 'Aa1Aa1Aa1Aa1', 'Aa1Aa1Aa1Aa', '            ', 'Zz9!Zz9!Zz9!Zz9!', '',
  ];
  for (const s of samples) {
    const server = checkPasswordPolicy(s).ok;
    const client = password.safeParse(s).success;
    assert.equal(client, server, `mismatch for ${JSON.stringify(s.slice(0, 20))}: client=${client} server=${server}`);
  }
  const email = 'priya.sharma@example.com';
  assert.equal(passwordRules('Priya.Sharma-2026x', email).every((r) => r.met), false);
  assert.equal(checkPasswordPolicy('Priya.Sharma-2026x', { email }).ok, false);
});

test('registration: terms must be accepted, dates cannot be in the future', () => {
  const base = { organizationSlug: 'city-care', firstName: 'A', lastName: 'B', email: 'a@b.co', dateOfBirth: '1990-01-01', gender: 'female', password: 'Str0ng-enough-pass', acceptTerms: true };
  assert.equal(runSchema(registerPatientSchema, base).errors, null);
  assert.ok(runSchema(registerPatientSchema, { ...base, acceptTerms: false }).errors.acceptTerms);
  assert.ok(runSchema(registerPatientSchema, { ...base, dateOfBirth: '2999-01-01' }).errors.dateOfBirth);
  assert.ok(runSchema(registerPatientSchema, { ...base, dateOfBirth: '1990-02-31' }).errors.dateOfBirth, 'impossible calendar dates fail');
  assert.ok(runSchema(registerPatientSchema, { ...base, organizationSlug: 'x' }).errors.organizationSlug);
});

test('patient signup allows standalone accounts and requires birth date when a clinic code is supplied', () => {
  const base = { organizationSlug: '', firstName: 'A', lastName: 'B', email: 'a@b.co', phone: '', dateOfBirth: '', gender: 'unknown', password: 'Str0ng-enough-pass', acceptTerms: true };
  assert.equal(runSchema(registerPatientSchema, base).errors, null);
  assert.ok(runSchema(registerPatientSchema, { ...base, organizationSlug: 'city-care' }).errors.dateOfBirth);
  assert.equal(runSchema(registerPatientSchema, { ...base, organizationSlug: 'city-care', dateOfBirth: '1990-01-01' }).errors, null);
  assert.equal(runSchema(joinOrganizationSchema, { organizationSlug: 'city-care' }).errors, null);
});

test('reset: passwords must match and satisfy the policy', () => {
  assert.ok(runSchema(resetSchema, { password: 'Str0ng-enough-pass', confirm: 'different' }).errors.confirm);
  assert.equal(runSchema(resetSchema, { password: 'Str0ng-enough-pass', confirm: 'Str0ng-enough-pass' }).errors, null);
  assert.ok(runSchema(resetSchema, { password: 'weak', confirm: 'weak' }).errors.password);
});

test('change password / patient / invite / role / org settings / suspend schemas', () => {
  assert.ok(runSchema(changePasswordSchema, { currentPassword: '', newPassword: 'weak' }).errors.currentPassword);
  assert.equal(runSchema(patientSchema, { firstName: 'A', lastName: 'B', dateOfBirth: '1990-01-01', gender: 'male', bloodGroup: 'O+', phone: '+91 98765 43210', email: '' }).errors, null);
  assert.ok(runSchema(patientSchema, { firstName: 'A', lastName: 'B', dateOfBirth: '1990-01-01', gender: 'male', bloodGroup: 'Z+', phone: '' }).errors.bloodGroup);
  assert.ok(runSchema(patientSchema, { firstName: 'A', lastName: 'B', dateOfBirth: '1990-01-01', gender: 'male', bloodGroup: 'O+', phone: 'abc' }).errors.phone);
  assert.ok(runSchema(inviteSchema, { firstName: 'A', lastName: 'B', email: 'a@b.co', roleKey: '' }).errors.roleKey);
  assert.ok(runSchema(roleSchema, { name: 'Ok name', permissions: [] }).errors.permissions);
  assert.equal(runSchema(roleSchema, { name: 'Ok name', permissions: ['patient:read'] }).errors, null);
  assert.ok(runSchema(orgSettingsSchema, { name: 'Hosp', timezone: 'Asia/Kolkata', primaryColor: 'blue' }).errors.primaryColor);
  assert.ok(runSchema(suspendSchema, { reason: 'no' }).errors.reason);
});

test('format helpers', () => {
  const dob = new Date(); dob.setUTCFullYear(dob.getUTCFullYear() - 30); dob.setUTCDate(dob.getUTCDate() - 2);
  assert.equal(ageFrom(dob.toISOString()), 30);
  assert.equal(ageFrom(null), '—');
  assert.equal(fullName({ firstName: 'Asha', lastName: 'Verma' }), 'Asha Verma');
  assert.equal(fullName(null), '—');
  assert.equal(initials({ firstName: 'asha', lastName: 'verma' }), 'AV');
  assert.equal(roleLabel('org_admin'), 'Organization Admin');
  assert.equal(roleLabel('custom_x', [{ key: 'custom_x', name: 'Front desk plus' }]), 'Front desk plus');
  assert.equal(roleLabel('custom_unknown'), 'Custom role');
  assert.equal(toDateInput('1990-05-06T00:00:00.000Z'), '1990-05-06');
  assert.equal(parseUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537'), 'Chrome on Windows');
});

test('permission helpers fail closed', () => {
  const id = { permissions: ['patient:read'] };
  assert.equal(hasPermission(id, 'patient:read'), true);
  assert.equal(hasPermission(id, 'patient:create'), false);
  assert.equal(hasPermission(null, 'patient:read'), false);
  assert.equal(hasPermission({}, 'patient:read'), false);
  assert.equal(hasAny(id, ['a:b', 'patient:read']), true);
  assert.equal(hasAny(id, []), true, 'no requirement => visible');
});
