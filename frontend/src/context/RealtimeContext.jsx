import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSocket } from '../lib/realtime.js';
import { useAuth } from './AuthContext.jsx';

const RealtimeContext = createContext(null);

/**
 * Keeps one authenticated socket open while a user is signed in to a clinic. It reconnects when the active clinic changes
 * (the access token is bound to one clinic) and disconnects on sign-out.
 */
export function RealtimeProvider({ children }) {
  const { status, identity } = useAuth();
  const orgId = identity?.activeOrganization?.id;
  const socketRef = useRef(null);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (status !== 'authenticated' || !orgId) return undefined;
    const s = createSocket();
    socketRef.current = s;
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    setSocket(s);
    s.connect();
    return () => { s.removeAllListeners(); s.disconnect(); socketRef.current = null; setSocket(null); setConnected(false); };
  }, [status, orgId]);

  const value = useMemo(() => ({ socket, connected }), [socket, connected]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtime = () => useContext(RealtimeContext) ?? { socket: null, connected: false };

/** Run `handler` for a socket event while the component is mounted. */
export function useSocketEvent(event, handler) {
  const { socket } = useRealtime();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!socket) return undefined;
    const fn = (...args) => ref.current(...args);
    socket.on(event, fn);
    return () => socket.off(event, fn);
  }, [socket, event]);
}
