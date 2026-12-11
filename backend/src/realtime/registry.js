/**
 * Leaf module: lets services push events to connected browsers without importing the socket server
 * (which would create an import cycle). Every function is a safe no-op when sockets are not running
 * (unit tests, scripts, the expiry sweeper before the server is up).
 */
let io = null;
export const setIo = (instance) => { io = instance; };
export const getIo = () => io;

/** Room names embed the organization so an appointment id alone can never address another tenant's room. */
export const apptRoom = (organizationId, appointmentId) => `appt:${organizationId}:${appointmentId}`;
export const callRoom = (organizationId, appointmentId) => `call:${organizationId}:${appointmentId}`;
export const userRoom = (userId) => `user:${userId}`;

export function emitToUser(userId, event, payload) {
  if (io && userId) io.to(userRoom(userId)).emit(event, payload);
}
export function emitToAppointment(organizationId, appointmentId, event, payload) {
  if (io) io.to(apptRoom(organizationId, appointmentId)).emit(event, payload);
}

/** Tell both people on an appointment that something changed so open lists/pages refresh themselves. */
export function notifyParticipants({ organizationId, appointmentId, patientUserId, doctorUserId, kind, by }) {
  const payload = { appointmentId: String(appointmentId), kind, by: by ? String(by) : undefined, at: new Date().toISOString() };
  for (const uid of new Set([patientUserId, doctorUserId].filter(Boolean).map(String))) {
    if (uid !== String(by)) emitToUser(uid, 'consult:update', { ...payload, organizationId: String(organizationId) });
  }
}
