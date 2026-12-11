import { io } from 'socket.io-client';
import { getAccessToken, refreshSession } from './api.js';

/**
 * One Socket.IO connection per signed-in tab. The access token is read at every (re)connect, and if the server says it
 * has expired we refresh the session through the normal httpOnly cookie flow and try again.
 */
export function createSocket() {
  const socket = io(import.meta.env.VITE_API_URL || undefined, {
    path: '/socket.io', autoConnect: false, transports: ['websocket', 'polling'],
    reconnectionDelayMax: 5000, auth: (cb) => cb({ token: getAccessToken() }),
  });
  let refreshing = false;
  socket.on('connect_error', async (err) => {
    const code = err?.data?.code;
    if ((code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED') && !refreshing) {
      refreshing = true;
      try { await refreshSession(); socket.connect(); } catch { /* the HTTP layer signs the user out */ } finally { refreshing = false; }
    }
  });
  socket.on('auth:expired', async () => { try { await refreshSession(); socket.connect(); } catch { /* signed out */ } });
  return socket;
}

/** Promise wrapper around Socket.IO acks. Rejects with the server's { code, message } error. */
export const emitAck = (socket, event, payload, timeoutMs = 8000) => new Promise((resolve, reject) => {
  if (!socket?.connected) return reject({ code: 'OFFLINE', message: 'You are offline. Reconnecting…' });
  socket.timeout(timeoutMs).emit(event, payload, (err, res) => {
    if (err) return reject({ code: 'TIMEOUT', message: 'No response from the server' });
    return res?.ok ? resolve(res) : reject(res?.error ?? { code: 'ERROR', message: 'Request failed' });
  });
});
