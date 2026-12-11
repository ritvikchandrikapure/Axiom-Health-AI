// Serialize booking creation and lifecycle changes within this API process.
// A database transaction / distributed coordination is still required for multi-instance deployment.
const tails = new Map();
export async function withOrganizationBookingLock(organizationId, work) {
  const key = String(organizationId);
  const prior = tails.get(key) ?? Promise.resolve();
  let release;
  const own = new Promise(resolve => { release = resolve; });
  tails.set(key, own);
  await prior;
  try { return await work(); }
  finally { release(); if (tails.get(key) === own) tails.delete(key); }
}
