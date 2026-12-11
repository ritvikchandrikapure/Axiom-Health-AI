// Adds realistic sample bookings through the public API (so every business rule applies).
// Run with the API up:  npm run seed:sample     (needs SEED_DEMO_PASSWORD in .env)
const API = process.env.SEED_API_URL || 'http://127.0.0.1:5000/api/v1';
const PASSWORD = process.env.SEED_DEMO_PASSWORD;
if (!PASSWORD) { console.error('Set SEED_DEMO_PASSWORD in backend/.env'); process.exit(1); }
const unwrap = (b) => (b && b.data !== undefined ? b.data : b);

async function call(token, method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Origin: process.env.CLIENT_URL || 'http://localhost:5173', ...(token && { Authorization: `Bearer ${token}` }) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${json?.error?.message || ''}`);
  return unwrap(json);
}
const login = async (email) => (await call(null, 'POST', '/auth/login', { email, password: PASSWORD })).accessToken;
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const patient = await login('patient@beta.demo.local');
const doctor = await login('doctor@beta.demo.local');
const doctors = await call(patient, 'GET', '/doctors');
const doc = doctors.find((d) => d.bookingStatus === 'bookable');
if (!doc) throw new Error('No bookable doctor found - run npm run seed first');

async function firstSlot(from, skip = 0) {
  let seen = 0;
  for (let n = from; n < from + 14; n += 1) {
    const { slots } = await call(patient, 'GET', `/doctors/${doc.userId}/slots?date=${day(n)}`);
    for (const s of slots.filter((x) => x.available)) { if (seen++ >= skip) return s; }
  }
  throw new Error('No free slot');
}
const plan = [
  { mode: 'in_person', paymentMode: 'offline', from: 1, skip: 0, reason: 'Seasonal fever and cough' },
  { mode: 'in_person', paymentMode: 'online', from: 1, skip: 3, reason: 'Routine blood pressure check', pay: true },
  { mode: 'chat', from: 2, skip: 0, reason: 'Follow-up on test reports', pay: true, accept: true },
  { mode: 'video', from: 2, skip: 4, reason: 'Recurring headaches', pay: true },
  { mode: 'video', from: 3, skip: 0, reason: 'Skin rash for a week' },
];
for (const p of plan) {
  try {
    const slot = await firstSlot(p.from, p.skip);
    const appt = await call(patient, 'POST', '/me/appointments', { doctorUserId: doc.userId, start: slot.start, mode: p.mode, reason: p.reason, ...(p.paymentMode && { paymentMode: p.paymentMode }) });
    if (p.pay) await call(patient, 'POST', `/me/appointments/${appt._id || appt.id}/pay`, { method: 'upi' });
    if (p.accept) await call(doctor, 'POST', `/consultations/${appt._id || appt.id}/accept`, {});
    console.log('created', p.mode, p.reason);
  } catch (e) { console.log('skipped:', p.reason, '-', e.message); }
}
