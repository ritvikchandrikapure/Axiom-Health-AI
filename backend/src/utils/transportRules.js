export const TRANSPORT_STATES = ['requested','reviewed','provider_confirmed','picked_up','handed_over','declined','cancelled'];
export const PROVIDER_STATES = ['unknown','available','unavailable'];
export const TRANSPORT_TTL_MS = 30 * 86400000;
export const AVAILABILITY_TTL_MS = 15 * 60000;
const transitions = { requested:['reviewed','declined'], reviewed:['provider_confirmed','declined'], provider_confirmed:['picked_up','cancelled'], picked_up:['handed_over'] };
export function canAdvanceTransport(from,to,actor) {
  if(actor==='patient') return to==='cancelled' && ['requested','reviewed'].includes(from);
  return actor==='staff' && (transitions[from]||[]).includes(to);
}
export function providerAvailability(p, now=Date.now()) {
  const age=Number(now)-new Date(p.availabilityAt).getTime();
  return p.active && Number.isFinite(age) && age>=0 && age<AVAILABILITY_TTL_MS && PROVIDER_STATES.includes(p.availability) ? p.availability : 'unknown';
}
export function requiresProvider(to) { return to==='provider_confirmed'; }
export function sameTransportPayload(a,b) {return a.pickup===b.pickup && a.destination===b.destination;}
