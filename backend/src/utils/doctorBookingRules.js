import { effectiveModes } from './consultationRules.js';
import { validateAvailability } from './slots.js';

export const doctorAccountFilter = (requireEmailVerification = true) => ({
  status: requireEmailVerification ? 'active' : { $in: ['active', 'pending_verification'] },
  deletionScheduledAt: null,
});

// Lean reads do not populate Mongoose defaults on older documents.
export function bookingStatus(profile, accountEligible) {
  if (!accountEligible) return 'account_unavailable';
  if (!profile) return 'schedule_missing';
  if (profile.acceptingAppointments === false) return 'paused';
  const windows = profile.weeklyAvailability;
  if (!Array.isArray(windows) || !windows.length) return 'schedule_missing';
  const duration = profile.slotMinutes ?? 15;
  if (![10, 15, 20, 30, 45, 60].includes(duration) || validateAvailability(windows, duration).length) return 'invalid_schedule';
  if (!effectiveModes(profile.consultationModes, profile.consultationFee ?? 0).length) return 'visit_unavailable';
  return 'bookable';
}
