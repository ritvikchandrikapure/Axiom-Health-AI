import { Server } from 'socket.io';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Appointment } from '../models/index.js';
import { buildAuthContext, validateSessionClaims } from '../middleware/authenticate.js';
import * as consult from '../services/consultation.service.js';
import { isValidId, scopeFilter } from '../utils/tenantScope.js';
import { socketClaims, sameSocketAuthority, requireOpenSocketRoom } from './accessRules.js';
import { apptRoom, callRoom, setIo, userRoom } from './registry.js';

const MAX_SDP = 60_000;
const MAX_CANDIDATE = 2_000;

/** Tiny per-socket token bucket: `cap` events per `windowMs`. */
function limiter(cap, windowMs) {
  let tokens = cap; let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(cap, tokens + ((now - last) / windowMs) * cap); last = now;
    if (tokens < 1) return false;
    tokens -= 1; return true;
  };
}

const fail = (err) => {
  const code = err?.code && typeof err.code === 'string' ? err.code : 'ERROR';
  const known = err?.status && err.status < 500;
  if (!known) logger.error('socket_handler_failed', { error: err?.message });
  return { ok: false, error: { code: known ? code : 'INTERNAL', message: known ? err.message : 'Something went wrong', ...(err?.details && { details: err.details }) } };
};

/** Attach Socket.IO to the existing HTTP server. Returns { io, close }. */
export function attachRealtime(httpServer) {
  const env = getEnv();
  const io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 100_000, // chat text and SDP only; files go through REST
    cors: { origin: env.corsOrigins, credentials: true },
  });
  setIo(io);

  // Same token + database re-validation as every REST call.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) throw Object.assign(new Error('Authentication required'), { data: { code: 'UNAUTHENTICATED' } });
      const auth = await buildAuthContext(token);
      if (!auth.organizationId) throw Object.assign(new Error('Select a clinic first'), { data: { code: 'NO_TENANT' } });
      socket.data.auth = auth;
      next();
    } catch (err) {
      const code = err?.data?.code ?? err?.code ?? 'UNAUTHENTICATED';
      const known = err?.data?.code || (err?.status && err.status < 500);
      next(Object.assign(new Error(known ? err.message : 'Authentication failed'), { data: { code: known ? code : 'UNAUTHENTICATED' } }));
    }
  });

  const socketGuards = new Map();
  io.on('connection', (socket) => {
    const auth = socket.data.auth;
    const claims = socketClaims(auth);
    const revalidate = async () => {
      const fresh = await validateSessionClaims(claims);
      if (!sameSocketAuthority(auth, fresh)) throw Object.assign(new Error('Access changed. Reconnect to continue.'), { status: 401, code: 'TOKEN_EXPIRED' });
    };
    const expire = () => { socket.emit('auth:expired'); socket.disconnect(true); };
    // Retain server-side functions locally, not in socket.data (which adapters may serialize).
    socketGuards.set(socket.id, { revalidate, expire });
    socket.join(userRoom(auth.userId));
    const chatRate = limiter(20, 10_000);
    const signalRate = limiter(200, 10_000);
    const miscRate = limiter(30, 10_000);

    const wrap = (rate, handler) => async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!rate()) return reply({ ok: false, error: { code: 'RATE_LIMITED', message: 'Slow down a little' } });
        if (!payload || typeof payload !== 'object' || !isValidId(payload.appointmentId)) return reply({ ok: false, error: { code: 'VALIDATION', message: 'Invalid request' } });
        try { await revalidate(); } catch (err) { reply(fail(err)); expire(); return; }
        return reply(await handler(payload));
      } catch (err) { return reply(fail(err)); }
    };
    const joined = (id) => socket.rooms.has(apptRoom(auth.organizationId, id));
    const needJoined = (id) => { if (!joined(id)) throw Object.assign(new Error('Join the consultation first'), { status: 409, code: 'NOT_JOINED' }); };

    const needOpen = async (id, video = false) => {
      needJoined(id);
      const access = await consult.getAccess(auth, id);
      requireOpenSocketRoom(access, video);
      return access;
    };

    const presence = (id, online) => socket.to(apptRoom(auth.organizationId, id)).emit('presence', { userId: auth.userId, role: socket.data.roles?.[id], online });

    socket.on('consult:join', wrap(miscRate, async ({ appointmentId }) => {
      const access = await consult.getAccess(auth, appointmentId);
      if (!access.state.canJoin) return { ok: false, error: { code: access.state.blocked, message: access.state.message, details: { opensAt: access.state.opensAt, closesAt: access.state.closesAt } } };
      const room = apptRoom(auth.organizationId, appointmentId);
      await socket.join(room);
      (socket.data.roles ??= {})[appointmentId] = access.role;
      const others = (await io.in(room).fetchSockets()).filter((s) => s.data.auth.userId !== auth.userId);
      if (others.length && !access.appointment.online?.startedAt) {
        await Appointment.updateOne(scopeFilter(auth.organizationId, { _id: appointmentId, 'online.startedAt': { $exists: false } }), { $set: { 'online.startedAt': new Date() } });
      }
      presence(appointmentId, true);
      return { ok: true, role: access.role, mode: access.appointment.mode, peerOnline: others.length > 0 };
    }));

    socket.on('consult:leave', wrap(miscRate, async ({ appointmentId }) => {
      needJoined(appointmentId);
      leaveCall(appointmentId);
      await socket.leave(apptRoom(auth.organizationId, appointmentId));
      presence(appointmentId, false);
      return { ok: true };
    }));

    socket.on('chat:send', wrap(chatRate, async ({ appointmentId, text, clientId }) => {
      needJoined(appointmentId);
      const { message } = await consult.sendText(auth, appointmentId, { text, clientId });
      return { ok: true, message };
    }));

    socket.on('chat:typing', wrap(miscRate, async ({ appointmentId, typing }) => {
      await needOpen(appointmentId);
      socket.to(apptRoom(auth.organizationId, appointmentId)).emit('chat:typing', { userId: auth.userId, role: socket.data.roles?.[appointmentId], typing: !!typing });
      return { ok: true };
    }));

    // ---- WebRTC signaling: relayed only between the two people who are IN THE CALL of this appointment.
    const leaveCall = (appointmentId) => {
      const cr = callRoom(auth.organizationId, appointmentId);
      if (socket.rooms.has(cr)) {
        socket.leave(cr);
        socket.to(cr).emit('call:peer-left', { userId: auth.userId });
      }
    };

    socket.on('call:join', wrap(miscRate, async ({ appointmentId }) => {
      needJoined(appointmentId);
      const access = await consult.getAccess(auth, appointmentId);
      if (!access.state.canJoin) return { ok: false, error: { code: access.state.blocked, message: access.state.message } };
      if (access.appointment.mode !== 'video') return { ok: false, error: { code: 'NOT_A_VIDEO_CONSULTATION', message: 'This is a chat consultation' } };
      const cr = callRoom(auth.organizationId, appointmentId);
      // one active call connection per person: an older tab is told it was replaced
      for (const s of await io.in(cr).fetchSockets()) {
        if (s.data.auth.userId === auth.userId && s.id !== socket.id) {
          s.emit('call:replaced', { appointmentId });
          s.leave(cr);
          socket.to(cr).emit('call:peer-left', { userId: auth.userId });
        }
      }
      const peerInCall = (await io.in(cr).fetchSockets()).some((s) => s.data.auth.userId !== auth.userId);
      await socket.join(cr);
      socket.to(cr).emit('call:peer-joined', { userId: auth.userId, role: access.role });
      return { ok: true, peerInCall };
    }));

    socket.on('call:leave', wrap(miscRate, async ({ appointmentId }) => { leaveCall(appointmentId); return { ok: true }; }));

    socket.on('rtc:signal', wrap(signalRate, async ({ appointmentId, description, candidate }) => {
      const cr = callRoom(auth.organizationId, appointmentId);
      if (!socket.rooms.has(cr)) throw Object.assign(new Error('Join the call first'), { status: 409, code: 'NOT_IN_CALL' });
      await needOpen(appointmentId, true);
      const out = {};
      if (description) {
        if (!['offer', 'answer', 'rollback'].includes(description.type) || (description.sdp !== undefined && (typeof description.sdp !== 'string' || description.sdp.length > MAX_SDP))) throw Object.assign(new Error('Invalid description'), { status: 400, code: 'VALIDATION' });
        out.description = { type: description.type, sdp: description.sdp };
      }
      if (candidate) {
        if (typeof candidate !== 'object' || JSON.stringify(candidate).length > MAX_CANDIDATE) throw Object.assign(new Error('Invalid candidate'), { status: 400, code: 'VALIDATION' });
        out.candidate = candidate;
      }
      if (!out.description && !out.candidate) throw Object.assign(new Error('Nothing to relay'), { status: 400, code: 'VALIDATION' });
      socket.to(cr).emit('rtc:signal', { ...out, from: auth.userId });
      return { ok: true };
    }));

    socket.on('call:media-state', wrap(miscRate, async ({ appointmentId, audio, video }) => {
      if (!socket.rooms.has(callRoom(auth.organizationId, appointmentId))) throw Object.assign(new Error('Join the call first'), { status: 409, code: 'NOT_IN_CALL' });
      await needOpen(appointmentId, true);
      socket.to(callRoom(auth.organizationId, appointmentId)).emit('call:media-state', { userId: auth.userId, audio: !!audio, video: !!video });
      return { ok: true };
    }));

    socket.on('disconnect', () => socketGuards.delete(socket.id));
    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        const [kind, org, id] = room.split(':');
        if (org !== auth.organizationId) continue;
        if (kind === 'call') socket.to(room).emit('call:peer-left', { userId: auth.userId });
        if (kind === 'appt') socket.to(room).emit('presence', { userId: auth.userId, role: socket.data.roles?.[id], online: false });
      }
    });
  });

  // Idle connections also lose access after revocation or a room closing. No overlapping sweeps.
  let sweeping = false;
  const timer = setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const socket of io.sockets.sockets.values()) {
        const guard = socketGuards.get(socket.id);
        if (!guard) continue;
        try {
          await guard.revalidate();
          const auth = socket.data.auth;
          for (const room of [...socket.rooms]) {
            const [kind, org, id] = room.split(':');
            if (!['appt', 'call'].includes(kind) || org !== auth.organizationId) continue;
            const access = await consult.getAccess(auth, id);
            requireOpenSocketRoom(access, kind === 'call');
          }
        } catch { guard.expire(); }
      }
    } finally { sweeping = false; }
  }, 60_000);
  timer.unref();

  return { io, close: () => { clearInterval(timer); setIo(null); return new Promise((r) => io.close(() => r())); } };
}
