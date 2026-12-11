/** Usage caps. Pure so the rules can be tested; the service supplies today's counters. */
export function evaluateQuota({ userRequestsToday, orgTokensToday }, limits) {
  if (userRequestsToday >= limits.perUserRequests) return { ok: false, code: 'AI_USER_LIMIT', message: 'You have reached today\'s AI limit. It resets tomorrow.' };
  if (orgTokensToday >= limits.perOrgTokens) return { ok: false, code: 'AI_ORG_LIMIT', message: 'Your organization has used its AI allowance for today.' };
  return { ok: true };
}

/** UTC calendar day key, e.g. "2026-12-02". */
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
