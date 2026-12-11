// Client-side consistency guard only. The backend still verifies JWT signatures and permissions.
export function sessionScope(token) {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.use !== 'access' || !payload.sub || !payload.sid) return null;
    return JSON.stringify([payload.sub, payload.sid, payload.oid ?? null, payload.mid ?? null]);
  } catch { return null; }
}
export const sameSessionScope = (a, b) => Boolean(a && b && a === b);
