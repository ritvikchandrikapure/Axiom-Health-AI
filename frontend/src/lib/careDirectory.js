export const VISIT_OPTIONS = Object.freeze({ in_person: 'In-person visit', video: 'Video consultation', chat: 'Chat consultation' });
export const addressText = facility => ['line1','line2','city','state','postalCode'].map(key => facility.address?.[key]).filter(Boolean).join(', ');
export const bookingPath = (id, mode) => `/patient/appointments?${new URLSearchParams({ facility: id, book: mode })}`;
export function requestedVisit(params, activeId) {
  const mode = params.get('book');
  return activeId && params.get('facility') === activeId && Object.hasOwn(VISIT_OPTIONS, mode) ? mode : null;
}
