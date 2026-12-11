/** Account lockout policy as pure functions over a plain { failedLoginCount, lockUntil } shape. */
export function isLocked(user, now = Date.now()) {
  return Boolean(user.lockUntil) && new Date(user.lockUntil).getTime() > now;
}

/** Returns the field updates to apply after a failed attempt. An expired lock restarts the counter. */
export function onFailedLogin(user, { maxAttempts, lockMinutes, now = Date.now() }) {
  const lockExpired = user.lockUntil && new Date(user.lockUntil).getTime() <= now;
  const count = (lockExpired ? 0 : user.failedLoginCount || 0) + 1;
  if (count >= maxAttempts) return { failedLoginCount: count, lockUntil: new Date(now + lockMinutes * 60_000) };
  return { failedLoginCount: count, lockUntil: null };
}

export const onSuccessfulLogin = () => ({ failedLoginCount: 0, lockUntil: null });
