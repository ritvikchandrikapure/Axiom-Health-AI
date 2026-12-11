import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken, setAuthFailureHandler, unwrap } from '../lib/api.js';
import { hasPermission } from '../lib/permissions.js';
import { applyBrandColor } from '../lib/theme.js';

const AuthContext = createContext(null);

/**
 * status: 'loading' (checking for an existing session) | 'authenticated' | 'anonymous'.
 * The identity (user, role, permissions, active organization) always comes from the server.
 */
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [identity, setIdentity] = useState(null);

  const applySession = useCallback((data) => {
    setAccessToken(data.accessToken);
    const { accessToken, expiresIn, ...rest } = data; // eslint-disable-line no-unused-vars
    setIdentity(rest);
    setStatus('authenticated');
  }, []);

  const clear = useCallback(() => { setAccessToken(null); setIdentity(null); setStatus('anonymous'); }, []);

  useEffect(() => {
    setAuthFailureHandler(clear);
    let cancelled = false;
    refreshSession()
      .then((data) => { if (!cancelled) applySession(data); })
      .catch(() => { if (!cancelled) clear(); });
    return () => { cancelled = true; };
  }, [applySession, clear]);

  useEffect(() => {
    applyBrandColor(identity?.activeOrganization?.primaryColor);
  }, [identity?.activeOrganization?.primaryColor]);

  const login = useCallback(async (email, password) => {
    const data = unwrap(await api.post('/auth/login', { email, password }));
    if (data.mfaRequired) return { mfaRequired: true, mfaToken: data.mfaToken };
    applySession(data);
    return { mfaRequired: false, identity: data };
  }, [applySession]);

  const completeMfa = useCallback(async (mfaToken, code) => {
    const data = unwrap(await api.post('/auth/mfa/login', { mfaToken, code }));
    applySession(data);
    return data;
  }, [applySession]);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { /* the cookie may already be gone; sign out locally regardless */ }
    clear();
  }, [clear]);

  const switchOrganization = useCallback(async (organizationId) => {
    const data = unwrap(await api.post('/auth/switch-organization', { organizationId }));
    applySession(data);
    return data;
  }, [applySession]);

  const joinOrganization = useCallback(async (details) => {
    const data = unwrap(await api.post('/auth/join-organization', details));
    applySession(data);
    return data;
  }, [applySession]);

  const selectBookingOrganization = useCallback(async (details) => {
    const data = unwrap(await api.post('/auth/booking-context', details));
    applySession(data);
    return data;
  }, [applySession]);

  const reloadIdentity = useCallback(async () => {
    const data = unwrap(await api.get('/auth/me'));
    setIdentity(data);
  }, []);

  const value = useMemo(() => ({
    status, identity, login, completeMfa, logout, switchOrganization, joinOrganization, selectBookingOrganization, reloadIdentity, applySession,
    can: (p) => hasPermission(identity, p),
  }), [status, identity, login, completeMfa, logout, switchOrganization, joinOrganization, selectBookingOrganization, reloadIdentity, applySession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
};
