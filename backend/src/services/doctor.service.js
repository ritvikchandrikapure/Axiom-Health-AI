import { DoctorProfile, Membership, User } from '../models/index.js';
import { conflict, notFound, badRequest } from '../utils/httpErrors.js';
import { addDays, generateSlots, zonedDateString, zonedToUtc } from '../utils/slots.js';
import { tenantRepo } from '../utils/tenantScope.js';
import { Appointment } from '../models/index.js';
import { recordAudit } from './audit.service.js';
import { userNameMap } from './care.helpers.js';
import { resolveRole } from './role.service.js';
import { getEnv } from '../config/env.js';
import { bookingStatus, doctorAccountFilter } from '../utils/doctorBookingRules.js';
import { DEFAULT_CONSULTATION_MODES, ONLINE_MODES, effectiveModes } from '../utils/consultationRules.js';

const MAX_DAYS_AHEAD = 90;

/** A "doctor" is any active member whose role carries clinical:sign (built-in doctor or a custom role with it). */
async function doctorMemberships(auth, onlyUserId) {
  const repo = tenantRepo(Membership, auth.organizationId);
  const memberships = await repo.find({ status: 'active', ...(onlyUserId ? { userId: onlyUserId } : {}) }).lean();
  const cache = new Map();
  const out = [];
  for (const m of memberships) {
    if (!cache.has(m.roleKey)) {
      cache.set(m.roleKey, await resolveRole(auth.organizationId, m.roleKey).then((r) => r.permissions.includes('clinical:sign')).catch(() => false));
    }
    if (cache.get(m.roleKey)) out.push(m);
  }
  return out;
}

export async function assertDoctor(auth, userId) {
  const [m] = await doctorMemberships(auth, userId);
  if (!m) throw notFound('Doctor not found');
  return m;
}

const publicProfile = (p) => p && ({
  specialty: p.specialty, qualifications: p.qualifications, registrationNumber: p.registrationNumber, bio: p.bio,
  consultationFee: p.consultationFee ?? 0, slotMinutes: p.slotMinutes ?? 15, acceptingAppointments: p.acceptingAppointments !== false,
  // Chat/video only count when the doctor has a fee (online consultations are always paid).
  consultationModes: effectiveModes(p.consultationModes, p.consultationFee),
  onlineNeedsFee: effectiveModes(p.consultationModes, p.consultationFee).length < (p.consultationModes?.length ? p.consultationModes : DEFAULT_CONSULTATION_MODES).length,
  weeklyAvailability: p.weeklyAvailability ?? [],
});

/** forBooking=true hides doctors who have no schedule or are not accepting appointments (patient view). */
export async function listDoctors(auth, { forBooking = false } = {}) {
  const members = await doctorMemberships(auth);
  const ids = members.map((m) => m.userId);
  const [names, profiles, eligibleUsers] = await Promise.all([
    userNameMap(ids),
    tenantRepo(DoctorProfile, auth.organizationId).find({ userId: { $in: ids } }).lean(),
    User.find({ _id: { $in: ids }, ...doctorAccountFilter(getEnv().REQUIRE_EMAIL_VERIFICATION) }).select('_id').lean(),
  ]);
  const byUser = new Map(profiles.map((p) => [String(p.userId), p]));
  const eligibleIds = new Set(eligibleUsers.map(u => String(u._id)));
  const rows = members.map((m) => {
    const p = byUser.get(String(m.userId));
    return { userId: String(m.userId), name: names.get(String(m.userId)) ?? 'Doctor', roleKey: m.roleKey, hasProfile: Boolean(p), ...publicProfile(p), bookingStatus: bookingStatus(p, eligibleIds.has(String(m.userId))) };
  });
  const filtered = forBooking ? rows.filter((r) => r.bookingStatus === 'bookable') : rows;
  return filtered.sort((a, b) => a.name.localeCompare(b.name));
}

export async function upsertProfile(auth, userId, input, ctx) {
  await assertDoctor(auth, userId);
  const repo = tenantRepo(DoctorProfile, auth.organizationId);
  const existing = await repo.findOne({ userId }).lean();
  // Online consultations are always paid, so a doctor cannot offer them without a fee.
  const finalFee = input.consultationFee ?? existing?.consultationFee ?? 0;
  const explicitModes = input.consultationModes ?? (existing?.consultationModes?.length ? existing.consultationModes : null);
  if (finalFee <= 0 && explicitModes?.some((m) => ONLINE_MODES.includes(m)) && (input.consultationModes || input.consultationFee !== undefined)) {
    throw badRequest('Set a consultation fee above 0 to offer chat or video consultations. Patients pay online before they can connect.', undefined, 'FEE_REQUIRED_FOR_ONLINE');
  }
  const profile = existing
    ? await repo.updateById(existing._id, { ...input, accountDeletionDisabledAt: null })
    : await repo.create({ ...input, userId });
  await recordAudit({ ctx, auth, action: 'doctor.profile.saved', resourceType: 'doctor_profile', resourceId: userId, metadata: { fields: Object.keys(input) } });
  return publicProfile(profile.toObject());
}

export async function getProfile(auth, userId) {
  await assertDoctor(auth, userId);
  const p = await tenantRepo(DoctorProfile, auth.organizationId).findOne({ userId }).lean();
  return { userId: String(userId), hasProfile: Boolean(p), ...(publicProfile(p) ?? { weeklyAvailability: [], slotMinutes: 15, acceptingAppointments: true, consultationFee: 0, consultationModes: effectiveModes(undefined, 0), onlineNeedsFee: true }) };
}

/** Slots (available or not) for one doctor on one local date. `excludeAppointmentId` lets a reschedule ignore its own booking. */
export async function slotsFor(auth, doctorUserId, date, { excludeAppointmentId, minLeadMinutes = 0 } = {}) {
  const tz = auth.organization.timezone;
  const today = zonedDateString(new Date(), tz);
  if (date < today) throw badRequest('Choose today or a future date', undefined, 'DATE_IN_PAST');
  if (date > addDays(today, MAX_DAYS_AHEAD)) throw badRequest(`Bookings open up to ${MAX_DAYS_AHEAD} days ahead`, undefined, 'DATE_TOO_FAR');
  await assertDoctor(auth, doctorUserId);
  const [profile, eligible] = await Promise.all([
    tenantRepo(DoctorProfile, auth.organizationId).findOne({ userId: doctorUserId }).lean(),
    User.exists({ _id: doctorUserId, ...doctorAccountFilter(getEnv().REQUIRE_EMAIL_VERIFICATION) }),
  ]);
  if (bookingStatus(profile, Boolean(eligible)) !== 'bookable') {
    throw conflict('This doctor is not taking appointments right now', 'DOCTOR_NOT_AVAILABLE');
  }
  const dayStart = zonedToUtc(date, '00:00', tz);
  const dayEnd = zonedToUtc(addDays(date, 1), '00:00', tz);
  const booked = await tenantRepo(Appointment, auth.organizationId).find({
    doctorUserId, active: true, start: { $lt: dayEnd }, end: { $gt: dayStart },
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
  }, { select: 'start end' }).lean();
  const slots = generateSlots({ date, windows: profile.weeklyAvailability, slotMinutes: profile.slotMinutes ?? 15, tz, booked, minLeadMinutes });
  return {
    date, timezone: tz, slotMinutes: profile.slotMinutes ?? 15, consultationFee: profile.consultationFee ?? 0,
    consultationModes: effectiveModes(profile.consultationModes, profile.consultationFee), slots,
  };
}
