import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, CardBody } from '../../components/ui/index.js';

const modes = {
  crowd: { title: 'Several people are present', steps: ['Ask one person to call 112 and follow the operator.', 'Ask another to check responsiveness and normal breathing, if the scene is safe.', 'Ask someone to guide responders to the exact location and bring an AED if nearby.'] },
  aloneWithPatient: { title: 'I am the only helper', steps: ['Call 112 and use speakerphone if safe.', 'Tell the operator whether the person responds and breathes normally.', 'Stay with the person if safe and follow operator instructions.'] },
  self: { title: 'I need help and am alone', steps: ['Call 112 now; do not drive yourself.', 'Tell the operator your exact location and what is happening.', 'If safe, make it easier for responders to reach you. Manually share your location with a trusted contact.'] },
};
export default function EmergencyActions({ patient = false }) {
  const [mode, setMode] = useState('');
  const selected = modes[mode];
  return <Card>
    <CardHeader title="Emergency action guide" description="Choose your situation after calling 112. No diagnosis, login or AI response is required." />
    <CardBody className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Emergency situation">
        {Object.entries(modes).map(([key, value]) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)} className={`min-h-14 rounded-xl border p-3 text-left text-sm font-semibold focus-visible:outline focus-visible:outline-2 ${mode === key ? 'border-brand text-brand' : 'border-line'}`}>{value.title}</button>)}
      </div>
      {selected && <section className="rounded-xl border border-line p-4" aria-live="polite"><h3 className="font-semibold">{selected.title}</h3><ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{selected.steps.map(step => <li key={step}>{step}</li>)}</ol></section>}
      <a className="flex min-h-12 items-center justify-center rounded-xl border border-line px-4 py-3 text-center font-semibold text-brand" href="/emergency-offline/index.html">Open first-aid guide · English / हिंदी / मराठी</a>
      <p className="text-xs text-ink-muted">Save the guide for offline use before you need it.</p>
      {patient && <><Link className="block text-sm font-semibold text-brand underline" to="/patient/assistant">Existing AI health assistant — non-emergency questions only</Link><p className="text-xs text-ink-muted">Never wait for AI to answer during an emergency.</p></>}
    </CardBody>
  </Card>;
}
