import { useEffect, useRef, useState } from 'react';
import { BellRing, PhoneCall } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Checkbox, Input } from '../../components/ui/index.js';
import { api, getErrorMessage, getFieldErrors, unwrap } from '../../lib/api.js';

const root = '/emergency/sos/me';
const alertLabels = {
  pending: 'Submitting to provider',
  accepted: 'Provider accepted',
  rejected: 'Provider rejected',
  unknown: 'Submission unconfirmed',
  unconfigured: 'Unavailable on this deployment',
  unverified: 'Email verification needed',
};
const fmt = value => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function ContactSetup({ initial, onSaved }) {
  const [contacts, setContacts] = useState(() => initial.map(contact => ({ ...contact, key: crypto.randomUUID() })));
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  function change(key, field, value) {
    setConsent(false);
    setNotice('');
    setContacts(current => current.map(contact => contact.key === key ? { ...contact, [field]: value } : contact));
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const saved = unwrap(await api.put(`${root}/contacts`, { contacts: contacts.map(({ name, phone }) => ({ name, phone })), consent }));
      setContacts(current => saved.map((contact, index) => ({ ...contact, key: current[index].key })));
      onSaved(saved);
      setConsent(false);
      setNotice(saved.length ? 'Emergency contacts saved.' : 'All emergency contacts removed.');
    } catch (error) {
      setNotice(Object.values(getFieldErrors(error))[0] || getErrorMessage(error, 'Could not save contacts.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-xl border border-line p-4" open={initial.length ? undefined : true}>
      <summary className="cursor-pointer font-semibold">Set up family contacts ({initial.length} saved)</summary>
      <form onSubmit={save} className="mt-4 space-y-4">
        <fieldset disabled={busy} className="space-y-3">
          {contacts.map((contact, index) => (
            <div key={contact.key} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input label={`Contact ${index + 1} name`} value={contact.name} required maxLength={80} onChange={event => change(contact.key, 'name', event.target.value)} />
              <Input label="Indian mobile number" type="tel" value={contact.phone} required maxLength={24} placeholder="+91" onChange={event => change(contact.key, 'phone', event.target.value)} />
              <Button variant="secondary" aria-label={`Remove contact ${index + 1}`} onClick={() => {
                setContacts(current => current.filter(item => item.key !== contact.key));
                setConsent(false);
                setNotice('');
              }}>Remove</Button>
            </div>
          ))}
          {contacts.length < 5 && <Button variant="secondary" onClick={() => {
            setContacts(current => [...current, { key: crypto.randomUUID(), name: '', phone: '' }]);
            setConsent(false);
            setNotice('');
          }}>Add contact</Button>}
          <Checkbox label="My listed contacts agree to receive SOS calls and texts. Anyone with the location link can view it until sharing ends." checked={consent} onChange={event => setConsent(event.target.checked)} />
          <Button type="submit" disabled={!consent} loading={busy}>Save family contacts</Button>
        </fieldset>
        {notice && <p role="status" className="text-sm">{notice}</p>}
      </form>
    </details>
  );
}

function useSosLocation(id, expiresAt) {
  const [message, setMessage] = useState('');
  useEffect(() => {
    setMessage('');
    if (!id) return;
    if (!navigator.geolocation) {
      setMessage('Location is unavailable on this device or connection. Tell 112 your landmark.');
      return;
    }
    const controller = new AbortController();
    let timer;
    const visit = () => {
      if (controller.signal.aborted || Date.now() >= Date.parse(expiresAt)) return;
      if (document.hidden) {
        timer = window.setTimeout(visit, 5000);
        return;
      }
      const schedule = () => { if (!controller.signal.aborted) timer = window.setTimeout(visit, 10000); };
      navigator.geolocation.getCurrentPosition(async fix => {
        if (controller.signal.aborted) return;
        const { latitude, longitude, accuracy } = fix.coords;
        try {
          const saved = unwrap(await api.patch(`${root}/${id}/location`, {
            location: { latitude, longitude, accuracy }, capturedAt: Math.round(fix.timestamp),
          }, { signal: controller.signal, timeout: 8000 }));
          if (!controller.signal.aborted) setMessage(`Last location uploaded at ${fmt(saved.locatedAt)}.`);
        } catch (error) {
          if (!controller.signal.aborted) setMessage(getErrorMessage(error, 'Location upload unconfirmed. Retrying while this page is open.'));
        } finally {
          schedule();
        }
      }, error => {
        if (controller.signal.aborted) return;
        setMessage(error.code === 1 ? 'Location permission is blocked. Allow location in browser settings.' : 'Waiting for GPS. Tell 112 your landmark if needed.');
        schedule();
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
    };
    visit();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id, expiresAt]);
  return message;
}

export default function PatientSos() {
  const [setup, setSetup] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const [locationPaused, setLocationPaused] = useState(false);
  const retry = useRef('');
  const locationStatus = useSosLocation(locationPaused ? undefined : session?.id, session?.expiresAt);

  async function refresh(signal) {
    try {
      const data = unwrap(await api.get(root, { signal, timeout: 8000 }));
      if (signal?.aborted) return;
      setSetup(data);
      setSession(data.session);
      setError('');
    } catch (error) {
      if (!signal?.aborted) setError(getErrorMessage(error, 'Could not load SOS settings.'));
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => setSession(current => current?.id === session.id ? null : current), Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session?.id, session?.expiresAt]);
  useEffect(() => {
    if (busy || !session?.alerts.some(alert => alert.sms === 'pending' || alert.call === 'pending')) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => refresh(controller.signal), 8000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [session, busy]);

  async function start() {
    if (busy) return;
    retry.current ||= crypto.randomUUID();
    setBusy(true);
    setError('');
    setShareStatus('');
    try {
      const started = unwrap(await api.post(`${root}/start`, { requestId: retry.current }, { timeout: 12000 }));
      setLocationPaused(false);
      setSession(started);
      retry.current = '';
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'SOS status is unconfirmed. Call 112 or contact family directly.'));
      if (requestError.response && requestError.response.status < 500) retry.current = '';
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    setLocationPaused(true);
    setBusy(true);
    setError('');
    try {
      await api.delete(`${root}/${session.id}`, { timeout: 8000 });
      setSession(null);
      setShareStatus('');
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not confirm that sharing stopped. Try again.'));
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Axiom HealthAI SOS', url: session.link });
      else await navigator.clipboard.writeText(session.link);
      setShareStatus(navigator.share ? '' : 'Location link copied.');
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setShareStatus('Open the location link and copy it from your address bar.');
    }
  }

  return (
    <Card>
      <CardHeader title="Family SOS" description="Alert saved family contacts and share your location during an emergency." />
      <CardBody className="space-y-4">
        {!setup && !error && <p role="status" className="text-sm">Loading SOS settings…</p>}
        {setup && !session && <>
          <p className="text-sm text-ink-muted">SOS uses your location for up to 60 minutes. Allow GPS and keep this page open and online for updates.</p>
          {(!setup.verified || !setup.channels.sms || !setup.channels.call) && <p className="text-sm text-danger">
            {!setup.verified ? 'Verify your email to enable automatic family alerts. You can still share the link yourself.' : 'One or more automatic alert channels are unavailable here. You can still share the link and call your contacts yourself.'}
          </p>}
          <Button variant="danger" size="lg" icon={BellRing} className="w-full sm:w-auto" onClick={start} loading={busy} disabled={!setup.contacts.length}>Activate SOS</Button>
          <ContactSetup initial={setup.contacts} onSaved={contacts => setSetup(current => ({ ...current, contacts }))} />
        </>}
        {session && <>
          <div className="space-y-3 rounded-xl border border-danger/30 p-4">
            <h3 className="font-semibold">SOS active until {fmt(session.expiresAt)}</h3>
            <p role="status" className="text-sm">{locationPaused ? 'Location uploads paused. The last fix may remain visible until sharing stops or expires.' : locationStatus || 'Requesting current location…'}</p>
            <p className="text-sm text-ink-muted">Keep this page open for updates. Switching to the dialer, locking your phone or losing data can pause them. The map shows the time of the last fix.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={share}>Share / copy location link</Button>
              <a href={session.link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand underline">Open location link</a>
              <Button variant="secondary" loading={busy} onClick={stop}>Stop sharing</Button>
            </div>
            {shareStatus && <p role="status" className="text-sm">{shareStatus}</p>}
          </div>
          <p className="text-sm text-ink-muted">Provider acceptance only confirms submission. Call your family directly if you need to reach them.</p>
          <ul className="divide-y divide-line rounded-xl border border-line px-4">
            {session.alerts.map(contact => <li key={contact.phone} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div><p className="font-medium">{contact.name}</p><p className="text-sm text-ink-muted">SMS · {alertLabels[contact.sms]} / Voice · {alertLabels[contact.call]}</p></div>
              <a className="inline-flex min-h-11 items-center gap-2 text-sm text-brand underline" href={`tel:${contact.phone}`}><PhoneCall size={16} aria-hidden /> Call {contact.name}</a>
            </li>)}
          </ul>
        </>}
        {error && <div className="space-y-2"><p role="alert" className="text-sm text-danger">{error}</p><Button variant="secondary" disabled={busy} onClick={() => refresh()}>Check SOS status</Button></div>}
      </CardBody>
    </Card>
  );
}
