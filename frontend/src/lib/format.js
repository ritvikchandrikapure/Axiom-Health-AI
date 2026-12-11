const dateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const formatDate = (v) => (v ? dateFmt.format(new Date(v)) : '—');
export const formatDateTime = (v) => (v ? dateTimeFmt.format(new Date(v)) : '—');
export const fullName = (p) => [p?.firstName, p?.lastName].filter(Boolean).join(' ') || '—';
export const initials = (p) => `${p?.firstName?.[0] ?? ''}${p?.lastName?.[0] ?? ''}`.toUpperCase() || '?';

export function ageFrom(dob) {
  if (!dob) return '—';
  const d = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - d.getUTCFullYear();
  const m = now.getMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getUTCDate())) age -= 1;
  return age;
}

export const toDateInput = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

const ROLE_LABELS = {
  super_admin: 'Super Admin', ai_ops_admin: 'AI Operations Admin', org_admin: 'Organization Admin', doctor: 'Doctor', clinic_owner_doctor: 'Clinic Owner & Doctor', nurse: 'Nurse',
  receptionist: 'Receptionist', lab_technician: 'Lab Technician', pharmacist: 'Pharmacist', billing_staff: 'Billing Staff', patient: 'Patient',
};
export const roleLabel = (key, roles = []) => ROLE_LABELS[key] ?? roles.find((r) => r.key === key)?.name ?? 'Custom role';
export const parseUserAgent = (ua = '') => {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown device';
  return `${browser} on ${os}`;
};

/** Times are always shown in the ORGANIZATION's time zone so staff and patients see the same clock. */
export const formatTime = (v, tz) => (v ? new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(v)) : '—');
export const formatDateTimeTz = (v, tz) => (v ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(v)) : '—');
export const formatDayTz = (v, tz) => (v ? new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: '2-digit', month: 'short', timeZone: tz }).format(new Date(v)) : '—');
/** "YYYY-MM-DD" for today on the wall clock of `tz`. */
export const todayIn = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const statusLabel = (s) => ({ scheduled: 'Scheduled', checked_in: 'Checked in', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show', draft: 'Draft', signed: 'Signed', issued: 'Issued' }[s] ?? s);
