export const CHECK_MINUTES = [0, 5, 15, 30, 60, 120];
export function checkState(row, now = new Date()) {
  if (+new Date(row.expiresAt) <= +now) return 'expired';
  if (row.closedAt) return +new Date(row.closedAt) >= +new Date(row.dueAt) ? 'checked_in_late' : 'checked_in';
  return +now >= +new Date(row.dueAt) ? 'missed' : 'waiting';
}
export function checkTimes(minutes, now = new Date()) {
  if (!CHECK_MINUTES.includes(minutes)) throw new RangeError('Unsupported timer');
  const dueAt = new Date(+now + minutes * 60000);
  return { dueAt, expiresAt: new Date(+dueAt + 24 * 3600000) };
}
export function grantCoversCheck(grant, owner, recipient, expiresAt, now = new Date()) {
  return grant?.status === 'active' && grant.safetyOptIn === true && String(grant.ownerUserId) === String(owner) && String(grant.recipientUserId) === String(recipient) && +new Date(grant.expiresAt) > +now && +new Date(grant.expiresAt) >= +new Date(expiresAt) && String(owner) !== String(recipient);
}
export function validLocation(v) {
  return !!v && Number.isFinite(v.lat) && Math.abs(v.lat) <= 90 && Number.isFinite(v.lng) && Math.abs(v.lng) <= 180 && Number.isFinite(v.accuracy) && v.accuracy >= 0 && v.accuracy <= 100000;
}
