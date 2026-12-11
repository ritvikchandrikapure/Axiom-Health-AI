import { useEffect, useState } from 'react';

export function ConnectivityNotice() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  if (online) return null;
  return <div role="status" className="fixed connectivity-notice left-3 right-3 z-50 mx-auto max-w-xl rounded-xl border border-warning bg-warning-50 p-3 text-sm text-warning-ink shadow-pop">You are offline. Changes are not saved. In an emergency <a className="font-semibold underline" href="/emergency-offline/index.html">Open saved public guide</a>.</div>;
}
