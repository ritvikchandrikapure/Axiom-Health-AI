import { TenantIsolationError } from './httpErrors.js';
const KEY_RE = /^[a-f0-9]{24}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(pdf|png|jpg|webp)$/;
export const validStorageKey = key => typeof key === 'string' && KEY_RE.test(key);
/** A tenant-owned document metadata row must never point to a different tenant's bytes. */
export function assertStorageOwner(organizationId, key) {
  if (typeof organizationId !== 'string' || !/^[a-f0-9]{24}$/.test(organizationId) || !validStorageKey(key) || !key.startsWith(`${organizationId}/`)) {
    throw new TenantIsolationError('medical document storage key does not belong to the active tenant');
  }
  return key;
}
