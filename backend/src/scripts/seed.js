/**
 * Seeds a Super Admin and (optionally) one synthetic demo organization.
 * Every demo record is synthetic. Passwords come from the environment; nothing secret is hard-coded.
 * Idempotent: re-running does not duplicate data.
 */
import { retireAxiomDemo } from '../services/organizationLifecycle.service.js';
import { connectDb, disconnectDb, syncPermissionCatalog } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { Appointment, DoctorProfile, Membership, Organization, OrganizationBranch, Patient, User, nextSequence } from '../models/index.js';
import { addDays, zonedDateString, zonedToUtc } from '../utils/slots.js';
import { hashPassword, checkPasswordPolicy } from '../utils/password.js';

const env = getEnv();
const log = (m) => process.stdout.write(`${m}\n`);

function requirePassword(name, value, email) {
  if (!value) throw new Error(`${name} is required (set it in .env)`);
  const r = checkPasswordPolicy(value, { email });
  if (!r.ok) throw new Error(`${name} is too weak: ${r.problems.join('; ')}`);
}

async function upsertUser({ email, firstName, lastName, password, platformRole = 'none' }) {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({
    email, firstName, lastName, platformRole, status: 'active', emailVerifiedAt: new Date(),
    passwordHash: await hashPassword(password), passwordChangedAt: new Date(),
  });
}

async function upsertOrg({ name, slug, type }) {
  let org = await Organization.findOne({ slug });
  if (!org) {
    org = await Organization.create({
      name, slug, type, status: 'active', contactEmail: `contact@${slug}.example`,
      settings: { ai: { enabled: env.AI_PROVIDER === 'mock' } },
    });
    await OrganizationBranch.create({ organizationId: org._id, name: 'Main branch', code: 'MAIN', isMain: true });
  }
  return org;
}

async function addMember(org, user, roleKey) {
  await Membership.updateOne(
    { organizationId: org._id, userId: user._id },
    { $setOnInsert: { roleKey, status: 'active', joinedAt: new Date() } },
    { upsert: true },
  );
  if (!user.lastActiveOrganizationId) await User.updateOne({ _id: user._id }, { $set: { lastActiveOrganizationId: org._id } });
}

const PATIENTS = [
  ['Asha', 'Verma', 'female', '1988-03-14'], ['Rohan', 'Kulkarni', 'male', '1975-11-02'], ['Meera', 'Nair', 'female', '1994-07-21'],
  ['Imran', 'Sheikh', 'male', '1982-01-30'], ['Kavya', 'Reddy', 'female', '2001-09-09'], ['Arjun', 'Mehta', 'male', '1969-05-18'],
];

async function seedDemoOrg({ name, slug, type, prefix }, password) {
  const org = await upsertOrg({ name, slug, type });
  const staff = [
    ['admin', 'Priya', 'Deshmukh', 'org_admin'], ['doctor', 'Sanjay', 'Joshi', 'doctor'],
    ['nurse', 'Neha', 'Patil', 'nurse'], ['reception', 'Vikram', 'Rao', 'receptionist'],
  ];
  for (const [local, firstName, lastName, role] of staff) {
    const user = await upsertUser({ email: `${local}@${prefix}.demo.local`, firstName, lastName, password });
    await addMember(org, user, role);
  }
  const patientUser = await upsertUser({ email: `patient@${prefix}.demo.local`, firstName: 'Anita', lastName: 'Kapoor', password });
  await addMember(org, patientUser, 'patient');
  if (!(await Patient.exists({ organizationId: org._id }))) {
    const all = [...PATIENTS, ['Anita', 'Kapoor', 'female', '1990-12-05', patientUser._id]];
    for (const [firstName, lastName, gender, dob, userId] of all) {
      const seq = await nextSequence(org._id, 'patient');
      await Patient.create({ organizationId: org._id, mrn: `P-${String(seq).padStart(6, '0')}`, firstName, lastName, gender, dateOfBirth: dob, userId, phone: `+91 98${String(10000000 + seq * 7919).slice(0, 8)}` });
    }
  }
  // doctor schedule (Mon-Sat, two sessions) so booking works immediately
  const doctor = await User.findOne({ email: `doctor@${prefix}.demo.local` });
  if (!(await DoctorProfile.exists({ organizationId: org._id, userId: doctor._id }))) {
    const weeklyAvailability = [1, 2, 3, 4, 5, 6].flatMap((day) => [{ day, start: '10:00', end: '13:00' }, { day, start: '15:00', end: '18:00' }]);
    await DoctorProfile.create({ organizationId: org._id, userId: doctor._id, specialty: 'General Medicine', qualifications: 'MBBS, MD', consultationFee: 500, slotMinutes: 15, consultationModes: ['in_person', 'chat', 'video'], weeklyAvailability });
  }
  // two demo appointments tomorrow (skipped if the org already has any)
  if (!(await Appointment.exists({ organizationId: org._id }))) {
    const tz = org.timezone;
    const day = addDays(zonedDateString(new Date(), tz), 1);
    const people = await Patient.find({ organizationId: org._id }).sort({ createdAt: 1 }).limit(2);
    for (const [i, p] of people.entries()) {
      const start = zonedToUtc(day, i === 0 ? '10:00' : '10:15', tz);
      await Appointment.create({ organizationId: org._id, patientId: p._id, doctorUserId: doctor._id, start, end: new Date(start.getTime() + 15 * 60000), reason: i === 0 ? 'Fever and cough' : 'Routine check-up', bookedVia: 'staff' });
    }
  }
  log(`demo org "${name}" ready (code: ${slug}); users: admin@, doctor@, nurse@, reception@, patient@${prefix}.demo.local`);
}

await connectDb();
await syncPermissionCatalog();
await retireAxiomDemo();

if (env.SUPER_ADMIN_EMAIL) {
  requirePassword('SUPER_ADMIN_PASSWORD', env.SUPER_ADMIN_PASSWORD, env.SUPER_ADMIN_EMAIL);
  await upsertUser({ email: env.SUPER_ADMIN_EMAIL.toLowerCase(), firstName: 'Platform', lastName: 'Admin', password: env.SUPER_ADMIN_PASSWORD, platformRole: 'super_admin' });
  log(`super admin ready: ${env.SUPER_ADMIN_EMAIL}`);
}

if (env.SEED_DEMO) {
  requirePassword('SEED_DEMO_PASSWORD', env.SEED_DEMO_PASSWORD, 'demo');
  await seedDemoOrg({ name: 'Riverside Demo Clinic', slug: 'riverside-demo-clinic', type: 'clinic', prefix: 'beta' }, env.SEED_DEMO_PASSWORD);
}

await disconnectDb();
