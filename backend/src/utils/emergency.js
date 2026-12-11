import { randomToken, hashToken } from './crypto.js';
export const EMERGENCY_TYPES = ['accident', 'unconscious_person', 'medical_emergency', 'other'];
export const INCIDENT_STATES = ['recorded', 'acknowledged', 'closed'];
export const ID_TTL_DAYS = 90;
export const INCIDENT_TTL_DAYS = 30;
export const emergencyCodePattern = /^[A-Za-z0-9_-]{43}$/;
export const expiresInDays = (now, days) => new Date(new Date(now).getTime() + days * 86400000);
export function newEmergencyId(now = new Date()) {
  const code = randomToken(32);
  return { code, hash: hashToken(code), expiresAt: expiresInDays(now, ID_TTL_DAYS) };
}
export function canAdvanceIncident(from, to) {
  return (from === 'recorded' && to === 'acknowledged') || (from === 'acknowledged' && to === 'closed');
}
export function validLocation(l) {
  return !!l && Number.isFinite(l.latitude) && Math.abs(l.latitude) <= 90 && Number.isFinite(l.longitude) && Math.abs(l.longitude) <= 180 && Number.isFinite(l.accuracy) && l.accuracy >= 0;
}
