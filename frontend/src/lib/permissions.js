/** UI-only convenience. The server re-checks every permission; hiding a control is never the security boundary. */
export const hasPermission = (identity, permission) => Boolean(identity?.permissions?.includes(permission));
export const hasAny = (identity, perms = []) => perms.length === 0 || perms.some((p) => hasPermission(identity, p));
