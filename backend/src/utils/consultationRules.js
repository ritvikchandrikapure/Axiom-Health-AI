/**
 * Pure rules for online consultations (chat / video). No database, no clock of its own:
 * every function takes `now` so it is deterministic and unit-testable.
 */
export const ONLINE_MODES = Object.freeze(['chat', 'video']);
export const isOnlineMode = (mode) => ONLINE_MODES.includes(mode);

// pending = online payment awaited; offline_due = patient chose to pay at the clinic
export const PAYMENT_STATUSES = Object.freeze(['not_required', 'pending', 'offline_due', 'paid', 'refunded', 'void']);
export const PAYMENT_MODES = Object.freeze(['online', 'offline']);
export const PAYMENT_METHODS = Object.freeze(['upi', 'card', 'netbanking', 'wallet']); // online (demo gateway)
export const OFFLINE_METHODS = Object.freeze(['cash', 'card', 'upi']); // collected at the clinic
export const CURRENCY = 'INR';

/** Money is stored as an integer number of paise so arithmetic never drifts (0.1 + 0.2 problem). */
export const toMinor = (rupees) => Math.round(Number(rupees) * 100);
export const fromMinor = (minor) => Number(minor) / 100;

/** The amount a patient must pay for a consultation with a doctor whose fee is `fee` (rupees). */
export function computeAmount(fee) {
  const amountMinor = Number.isFinite(Number(fee)) && Number(fee) > 0 ? toMinor(fee) : 0;
  return { amountMinor, currency: CURRENCY, required: amountMinor > 0 };
}

/**
 * Online consultations (chat/video) are only possible when the doctor has a fee, and are ALWAYS paid online before anything starts.
 * A doctor with no fee therefore does not offer them.
 */
export const effectiveModes = (modes, fee) => (modes?.length ? modes : DEFAULT_CONSULTATION_MODES).filter((m) => !ONLINE_MODES.includes(m) || Number(fee) > 0);

/**
 * How is this appointment paid? Pure decision used by booking and by editing.
 *  - online consultation: fee required, online payment required (no way to skip it)
 *  - in-person: patient chooses online (pay now) or offline (pay at the clinic); staff bookings are always offline
 *  - no fee: nothing to pay
 */
export function planPayment({ mode, paymentMode, feeRupees, now = new Date(), windowMinutes = 15 }) {
  const { amountMinor, required } = computeAmount(feeRupees);
  if (isOnlineMode(mode) && !required) return { error: 'ONLINE_FEE_REQUIRED' };
  if (!required) return { paymentStatus: 'not_required', amountMinor: 0 };
  const how = isOnlineMode(mode) || paymentMode === 'online' ? 'online' : 'offline';
  if (how === 'offline') return { paymentStatus: 'offline_due', paymentMode: 'offline', amountMinor };
  return { paymentStatus: 'pending', paymentMode: 'online', amountMinor, paymentDueAt: paymentDueAt(now, windowMinutes) };
}

export const paymentDueAt = (now, windowMinutes) => (windowMinutes > 0 ? new Date(now.getTime() + windowMinutes * 60000) : null);

export const CONSULTATION_MODE_CHOICES = Object.freeze(['in_person', 'chat', 'video']);
/** Visit types a doctor offers until they narrow it down in My schedule. Applies to every doctor whose profile does not say. */
export const DEFAULT_CONSULTATION_MODES = CONSULTATION_MODE_CHOICES;

/**
 * When may the two participants enter the room?
 * From `earlyMinutes` before the start until `graceMinutes` after the scheduled end.
 * With enforce=false (local demos) the window is always open.
 */
export function joinWindow({ start, end, now = new Date(), earlyMinutes = 10, graceMinutes = 30, enforce = true }) {
  const opensAt = new Date(new Date(start).getTime() - earlyMinutes * 60000);
  const closesAt = new Date(new Date(end).getTime() + graceMinutes * 60000);
  if (!enforce) return { open: true, state: 'open', opensAt, closesAt };
  if (now < opensAt) return { open: false, state: 'too_early', opensAt, closesAt };
  if (now > closesAt) return { open: false, state: 'closed', opensAt, closesAt };
  return { open: true, state: 'open', opensAt, closesAt };
}

/**
 * The single source of truth for "what can happen in this consultation right now".
 * Returns { canJoin, readOnly, blocked, message, opensAt, closesAt }.
 *   blocked codes: NOT_ONLINE, CANCELLED, DECLINED, PAYMENT_REQUIRED, PAYMENT_EXPIRED, AWAITING_DOCTOR,
 *                  COMPLETED, TOO_EARLY, WINDOW_CLOSED
 * `readOnly` means the transcript may still be read (history) even though nobody can post.
 */
export function roomState({ appointment: a, now = new Date(), cfg = {} }) {
  const none = (blocked, message, extra = {}) => ({ canJoin: false, readOnly: true, blocked, message, ...extra });
  if (!isOnlineMode(a.mode)) return none('NOT_ONLINE', 'This is not an online consultation');
  if (a.status === 'cancelled' || a.status === 'no_show') return none('CANCELLED', 'This consultation was cancelled');
  if (a.online?.requestStatus === 'declined') return none('DECLINED', 'The doctor declined this consultation');
  if (a.paymentStatus === 'refunded') return none('CANCELLED', 'This consultation was cancelled and refunded');
  if (a.paymentStatus === 'void') return none('PAYMENT_EXPIRED', 'Payment was not completed in time, so the booking was released');
  if (a.paymentStatus !== 'paid') return none('PAYMENT_REQUIRED', 'Complete the online payment to start this consultation'); // strict: only a PAID consultation can be entered
  if (a.online?.requestStatus !== 'accepted') return none('AWAITING_DOCTOR', 'Waiting for the doctor to accept this consultation');
  if (a.status === 'completed') return none('COMPLETED', 'This consultation has ended');

  const win = joinWindow({ start: a.start, end: a.end, now, ...cfg });
  if (win.state === 'too_early') return none('TOO_EARLY', 'The room opens shortly before the appointment time', { opensAt: win.opensAt, closesAt: win.closesAt });
  if (win.state === 'closed') return none('WINDOW_CLOSED', 'The time for this consultation has passed', { opensAt: win.opensAt, closesAt: win.closesAt });
  return { canJoin: true, readOnly: false, blocked: null, message: null, opensAt: win.opensAt, closesAt: win.closesAt };
}

/** Chat message limits shared by the socket handler and the REST attachment caption. */
export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_CAPTION_LENGTH = 500;

/** Cleans a chat message: collapses control characters, trims, rejects empties. Returns null when nothing is left. */
export function cleanMessageText(input, max = MAX_MESSAGE_LENGTH) {
  if (typeof input !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n').trim();
  if (!text || text.length > max) return null;
  return text;
}
