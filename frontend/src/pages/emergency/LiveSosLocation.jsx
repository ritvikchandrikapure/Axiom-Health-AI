import { useEffect, useState } from 'react';
import { api, unwrap } from '../../lib/api.js';
import { Card, CardBody, CardHeader } from '../../components/ui/index.js';

export default function LiveSosLocation() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [view, setView] = useState(null);
  const [message, setMessage] = useState('Checking location…');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!/^[-_A-Za-z0-9]{43}$/.test(token)) {
      setMessage('This SOS link is invalid.');
      return;
    }
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const data = unwrap(await api.post('/emergency/sos/live', { token }, { signal: controller.signal, timeout: 7000 }));
        if (controller.signal.aborted) return;
        setView(data);
        setNow(Date.now());
        setMessage(data.location ? '' : 'Waiting for the sender’s first GPS update.');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.response?.status === 404) {
          setView(null);
          setMessage('Location sharing has ended or is unavailable.');
          return;
        }
        setNow(Date.now());
        setMessage('Could not check for a new location. Retrying…');
      }
      timer = window.setTimeout(refresh, 8000);
    }
    refresh();
    const clock = window.setInterval(() => setNow(Date.now()), 5000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearInterval(clock);
    };
  }, [token]);
  const expired = view && now >= Date.parse(view.expiresAt);
  const location = !expired && view?.location;
  const stale = location && now - Date.parse(view.locatedAt) >= 30000;
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 sm:p-8">
      <Card>
        <CardHeader title="Emergency location" description="Axiom HealthAI family SOS" />
        <CardBody className="space-y-4">
          <a href="tel:112" className="inline-flex min-h-12 items-center rounded-xl bg-red-700 px-5 font-semibold text-white">Call 112</a>
          <p className="text-sm">If the sender needs help, contact them and tell 112 their last known location.</p>
          {(message || expired) && <p role="status" className="text-sm">{expired ? 'This location link has expired.' : message}</p>}
          {location && <div className="space-y-3 rounded-xl border border-line p-4">
            <p className="font-semibold">{stale ? 'Last known location · updates paused or delayed' : 'Latest reported location'}</p>
            <p className="text-sm">{location.latitude.toFixed(6)}, {location.longitude.toFixed(6)} · ±{Math.round(location.accuracy)} m</p>
            <p className="text-sm text-ink-muted">GPS fix at {new Date(view.locatedAt).toLocaleTimeString()} · shown in your local time</p>
            <a target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.latitude},${location.longitude}`)}`}>Open location in Maps</a>
          </div>}
        </CardBody>
      </Card>
    </main>
  );
}
