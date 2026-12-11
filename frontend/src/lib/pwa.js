// Browser-only state, no persistence and no patient information.
let promptEvent = null;
let registration = null;
let started = false;
let state = { installed: false, installAvailable: false, offline: 'checking', update: false, message: '' };
const listeners = new Set();
export const getPwaState = () => state;
export function subscribePwa(listener) { listeners.add(listener); return () => listeners.delete(listener); }
function patch(values) { state = { ...state, ...values }; listeners.forEach(listener => listener()); }
async function checkOffline() {
  try {
    const policyUrl = new URL('/pwa/policy.js', location.origin).href;
    const { CACHE_NAME, PUBLIC_ASSETS } = await import(/* @vite-ignore */ policyUrl);
    const existing = await caches.keys();
    if (!existing.includes(CACHE_NAME)) return patch({ offline: 'not-ready' });
    const cache = await caches.open(CACHE_NAME);
    const ready = (await Promise.all(PUBLIC_ASSETS.map(path => cache.match(new URL(path, location.origin).href)))).every(Boolean);
    patch({ offline: ready && !!navigator.serviceWorker.controller ? 'ready' : 'not-ready' });
  } catch { patch({ offline: 'not-ready' }); }
}
export function startPwa({ production }) {
  if (started) return;
  started = true;
  const standalone = window.matchMedia('(display-mode: standalone)');
  const detect = () => patch({ installed: standalone.matches || navigator.standalone === true });
  detect(); standalone.addEventListener?.('change', detect);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); promptEvent = event; patch({ installAvailable: true });
  });
  window.addEventListener('appinstalled', () => { promptEvent = null; patch({ installed: true, installAvailable: false, message: 'Installation reported by this browser.' }); });
  if (!production || !window.isSecureContext || !('serviceWorker' in navigator) || !('caches' in window)) {
    patch({ offline: 'unsupported', message: production ? 'Offline preparation needs a supported browser and HTTPS.' : 'Offline preparation is disabled in the Vite development server. Test a production preview.' });
    return;
  }
  const inspect = () => { patch({ update: !!registration?.waiting && !!navigator.serviceWorker.controller }); checkOffline(); };
  navigator.serviceWorker.addEventListener('controllerchange', inspect);
  window.addEventListener('online', inspect);
  window.addEventListener('focus', inspect);
  navigator.serviceWorker.register('/pwa-sw.js', { scope: '/', type: 'module', updateViaCache: 'none' }).then(reg => {
    registration = reg;
    const watch = worker => worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) patch({ offline: 'not-ready', message: 'Offline preparation failed. Reconnect and reload to retry.' });
      else inspect();
    });
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    inspect();
  }).catch(() => patch({ offline: 'not-ready', message: 'Offline preparation failed. Reconnect and reload to retry.' }));
}
export async function requestInstall() {
  const event = promptEvent;
  if (!event) return;
  promptEvent = null; patch({ installAvailable: false });
  try { await event.prompt(); const result = await event.userChoice; patch({ message: result.outcome === 'accepted' ? 'Installation accepted by browser.' : 'Installation dismissed. You may use your browser menu.' }); }
  catch { patch({ message: 'Installation was unavailable. Try the browser menu.' }); }
}
export async function applyPwaUpdate() {
  if (!registration?.waiting) return;
  // No forced reload in other tabs; this tab reloads only after explicit user action.
  const worker = registration.waiting;
  const listener = () => { if (navigator.serviceWorker.controller === worker) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', listener);
  worker.postMessage({ type: 'AXIOM_ACTIVATE_UPDATE' });
  patch({ message: 'Update requested. If the page does not reload, close other tabs and reopen the website.' });
  setTimeout(() => navigator.serviceWorker.removeEventListener('controllerchange', listener), 15000);
}
