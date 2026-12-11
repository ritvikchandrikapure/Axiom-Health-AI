import axios from 'axios';
import { createInflightReads, readKey } from './inflightReads.js';
import { sessionScope, sameSessionScope } from './sessionScope.js';

const baseURL = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;
export const api = axios.create({ baseURL, withCredentials: true, headers: { 'X-Axiom-Client': 'web' }, timeout: 20000 });

// The access token lives only in memory. A page reload recovers it through the httpOnly refresh cookie.
let accessToken = null;
let onAuthFailure = () => {};
let scopeRevision = 0;
let readEpoch = 0;
const inflightReads = createInflightReads();
export const setAccessToken = (t) => { if (sessionScope(accessToken) !== sessionScope(t)) scopeRevision++; accessToken = t; };
const changedScope = () => Object.assign(new Error('Your active clinic or session changed. Please reopen the page before trying again.'), { code: 'SESSION_CONTEXT_CHANGED' });
export const getAccessToken = () => accessToken;
export const setAuthFailureHandler = (fn) => { onAuthFailure = fn; };

api.interceptors.request.use((config) => {
  if (config._scopeRevision !== undefined && config._scopeRevision !== scopeRevision) throw changedScope();
  config._scopeRevision = scopeRevision;
  if (!['get', 'head', 'options'].includes((config.method || 'get').toLowerCase())) readEpoch++;
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One refresh at a time per tab; concurrent 401s share the same promise. */
export function refreshSession() {
  refreshing ??= (async () => {
    const revision = scopeRevision;
    const originalScope = sessionScope(accessToken);
    try {
      let res;
      try {
        res = await axios.post(`${baseURL}/auth/refresh`, null, { withCredentials: true, headers: { 'X-Axiom-Client': 'web' } });
      } catch (err) {
        if (err.response?.data?.error?.code !== 'REFRESH_RACE') throw err; // another tab just rotated; the new cookie is already set
        await sleep(400);
        res = await axios.post(`${baseURL}/auth/refresh`, null, { withCredentials: true, headers: { 'X-Axiom-Client': 'web' } });
      }
      if (revision !== scopeRevision) throw changedScope();
      if (originalScope && !sameSessionScope(originalScope, sessionScope(res.data.data.accessToken))) { onAuthFailure(); throw changedScope(); }
      setAccessToken(res.data.data.accessToken);
      return res.data.data;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

const NO_RETRY = ['/auth/login', '/auth/refresh', '/auth/mfa/login', '/auth/logout'];
api.interceptors.response.use((r) => {
  if (r.config._scopeRevision !== scopeRevision) throw changedScope();
  return r;
}, async (error) => {
  const { config, response } = error;
  if (config && config._scopeRevision !== scopeRevision) return Promise.reject(changedScope());
  if (response?.status === 401 && config && !config._retried && !NO_RETRY.some((p) => config.url?.includes(p))) {
    config._retried = true;
    try {
      const session = await refreshSession();
      if (config._scopeRevision !== scopeRevision) throw changedScope();
      config.headers.Authorization = `Bearer ${session.accessToken}`;
      return api(config);
    } catch (err) {
      if (err?.code === 'SESSION_CONTEXT_CHANGED' || config._scopeRevision !== scopeRevision) return Promise.reject(changedScope());
      onAuthFailure();
    }
  }
  return Promise.reject(error);
});

const SHAREABLE = new Set(['/ai/status', '/me/appointments', '/patients/me', '/journey/me', '/auth/booking-organizations', '/doctors', '/notifications']);
export function sharedGet(url, config = {}) {
  if (!accessToken || !sessionScope(accessToken) || !SHAREABLE.has(url) || Object.keys(config).some(k=>k!=='params') || Object.values(config.params || {}).some(v=>v!==null && !['string','number','boolean','undefined'].includes(typeof v))) return api.get(url, config);
  const revision=scopeRevision, key=readKey(revision,readEpoch,url,config.params);
  return inflightReads.run(key,()=>{
    if(revision!==scopeRevision) throw changedScope();
    return api.get(url, {...config, _scopeRevision:revision});
  }).then(response=>{if(revision!==scopeRevision)throw changedScope();return response;});
}

export const unwrap = (res) => res.data.data;
export const getMeta = (res) => res.data.meta;

export function getErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.code === 'SESSION_CONTEXT_CHANGED') return err.message;
  if (err?.response?.data?.error?.message) return err.response.data.error.message;
  if (err?.code === 'ECONNABORTED') return 'The request timed out. Check your connection and try again.';
  if (err?.message === 'Network Error') return 'Cannot reach the server. Check your connection and try again.';
  return fallback;
}
export const getErrorCode = (err) => err?.response?.data?.error?.code;

/** Map server validation details to { field: message } for inline display. */
export function getFieldErrors(err) {
  const details = err?.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.filter((d) => d.field).map((d) => [d.field, d.message]));
}
