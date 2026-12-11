export const APPOINTMENT_STATUSES = ['scheduled', 'checked_in', 'completed', 'cancelled', 'no_show'];
export const ACTIVE_STATUSES = ['scheduled', 'checked_in'];

const TRANSITIONS = {
  scheduled: ['checked_in', 'completed', 'cancelled', 'no_show'],
  checked_in: ['completed', 'cancelled'],
  completed: [], cancelled: [], no_show: [],
};

export const isActiveStatus = (s) => ACTIVE_STATUSES.includes(s);

/** Returns { ok, reason? }. A no-show can only be recorded once the appointment time has begun. */
export function checkTransition({ from, to, start, now = new Date() }) {
  if (!TRANSITIONS[from]) return { ok: false, reason: 'Unknown current status' };
  if (!TRANSITIONS[from].includes(to)) return { ok: false, reason: `Cannot change a ${from.replace('_', ' ')} appointment to ${to.replace('_', ' ')}` };
  if (to === 'no_show' && new Date(start) > now) return { ok: false, reason: 'An appointment cannot be marked no-show before it starts' };
  return { ok: true };
}

/** Patients may cancel only their own, still-scheduled, future appointments. */
export const patientCanCancel = ({ status, start }, now = new Date()) => status === 'scheduled' && new Date(start) > now;
