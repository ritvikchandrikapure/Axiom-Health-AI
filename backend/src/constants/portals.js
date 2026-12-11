/** Which portal a signed-in identity lands in. Mirrors frontend/src/config/portals.js. */
export const PORTALS = Object.freeze({
  SUPER_ADMIN: 'super-admin',
  HOSPITAL: 'hospital',
  DOCTOR: 'doctor',
  PATIENT: 'patient',
  AI_OPERATIONS: 'ai-operations',
});

export function portalFor({ platformRole = 'none', roleKey = null, patientAccount = false } = {}) {
  if (platformRole === 'super_admin') return PORTALS.SUPER_ADMIN;
  if (platformRole === 'ai_ops_admin') return PORTALS.AI_OPERATIONS;
  if (roleKey === 'doctor' || roleKey === 'clinic_owner_doctor') return PORTALS.DOCTOR;
  if (roleKey === 'patient' || patientAccount) return PORTALS.PATIENT;
  if (roleKey) return PORTALS.HOSPITAL; // org_admin, nurse, receptionist, lab, pharmacy, billing, custom
  return null;
}
