export const KINDS = ['lab', 'pharmacy', 'insurance'];
export const STATES = ['requested', 'confirmed', 'completed', 'declined', 'cancelled'];
export const ACCESS = Object.freeze({ lab: { read: 'lab:read', manage: 'lab:manage' }, pharmacy: { read: 'pharmacy:read', manage: 'pharmacy:manage' }, insurance: { read: 'billing:read', manage: 'billing:manage' } });
export function canTransition(from, to, patient = false) {
  if (patient) return from === 'requested' && to === 'cancelled';
  return (from === 'requested' && ['confirmed', 'declined'].includes(to)) || (from === 'confirmed' && ['completed', 'declined'].includes(to));
}
export function validCapacity(total, available) {
  return Number.isInteger(total) && Number.isInteger(available) && total >= 0 && total <= 10000 && available >= 0 && available <= total;
}
export const BED_MAX_AGE_MS = 30 * 60 * 1000;
export function capacityView(row, now = Date.now()) {
  const age = now - new Date(row.updatedAt).getTime();
  const stale = !Number.isFinite(age) || age < 0 || age > BED_MAX_AGE_MS;
  return { id: String(row._id), ward: row.ward, total: row.total, available: stale ? null : row.available, stale, updatedAt: row.updatedAt, revision: row.revision };
}
