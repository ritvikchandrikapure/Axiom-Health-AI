import LifecycleSettings from './LifecycleSettings.jsx';
import { ClinicQR } from '../../components/journey/Journey.jsx';
import { useEffect, useState } from 'react';
import { Button, Card, CardBody, CardHeader, ErrorState, Input, InlineAlert, PageHeader, Select, Skeleton } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useForm } from '../../hooks/useForm.js';
import { api, unwrap } from '../../lib/api.js';
import { applyBrandColor, isBrandColor } from '../../lib/theme.js';
import { orgSettingsSchema } from '../../lib/validators.js';

const TYPES = [{value:'hospital',label:'Hospital'},{value:'clinic',label:'Clinic'},{value:'laboratory',label:'Laboratory'},{value:'pharmacy',label:'Pharmacy'},{value:'diagnostic_center',label:'Diagnostic centre'},{value:'other',label:'Other'}];
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];

function SettingsForm({ org, onSaved }) {
  const toast = useToast();
  const { reloadIdentity } = useAuth();
  const savedColor = org.settings?.branding?.primaryColor ?? '#0F6B66';
  const zones = TIMEZONES.includes(org.timezone) ? TIMEZONES : [org.timezone, ...TIMEZONES];
  const form = useForm({
    schema: orgSettingsSchema,
    initial: { name: org.name, type: org.type, contactEmail: org.contactEmail ?? '', contactPhone: org.contactPhone ?? '', timezone: org.timezone, primaryColor: savedColor },
    onSubmit: async (v) => {
      await api.patch('/organization', { ...v, contactEmail: v.contactEmail || undefined, contactPhone: v.contactPhone || undefined });
      await reloadIdentity(); onSaved(); toast.success('Settings saved');
    },
  });
  useEffect(() => () => applyBrandColor(savedColor), [savedColor]);
  const onBrandColorChange = (event) => {
    const color = event.target.value;
    form.setValue('primaryColor', color);
    if (isBrandColor(color)) applyBrandColor(color, { preview: true });
  };
  return (
    <form onSubmit={form.handleSubmit} noValidate className="space-y-5">
      {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Organization name" required wrapperClassName="sm:col-span-2" {...form.bind('name')} />
        <Select label="Organization type" options={TYPES} hint="Shown on the patient hospital and clinic directory. Select the actual facility type." {...form.bind('type')} />
        <Input label="Contact email" type="email" {...form.bind('contactEmail')} />
        <Input label="Contact phone" type="tel" {...form.bind('contactPhone')} />
        <Select label="Time zone" options={zones.map((z) => ({ value: z, label: z.replace('_', ' ') }))} hint="Used for appointment times and reports." {...form.bind('timezone')} />
        <Input label="Brand colour" hint="Hex value, e.g. #0F6B66. Preview updates as you type; save to keep it." {...form.bind('primaryColor')} onChange={onBrandColorChange} />
      </div>
      <div className="flex items-center gap-4"><Button type="submit" loading={form.submitting}>Save changes</Button>
        <p className="text-xs text-ink-muted">Hospital code for patient sign-up: <code className="rounded bg-page px-1.5 py-0.5 font-medium">{org.slug}</code></p></div>
    </form>
  );
}

function ClinicAddress({ org, onSaved }) {
  const toast = useToast();
  const fields = [['line1','Street address'],['line2','Landmark / building'],['city','City'],['state','State'],['postalCode','PIN / postal code']];
  const [address, setAddress] = useState(() => Object.fromEntries(fields.map(([k]) => [k, org.address?.[k] ?? ''])));
  const [busy, setBusy] = useState(false);
  return <Card className="max-w-3xl"><CardHeader title="Facility address" description="Shown in the patient directory and appointment cards."/><CardBody><form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await api.patch('/organization', { address }); toast.success('Facility address saved'); onSaved(); } catch { toast.error('Could not save address. Check the fields and retry.'); } finally { setBusy(false); } }}>
    {fields.map(([k,label]) => <Input key={k} label={label} maxLength={k === 'postalCode' ? 20 : ['city','state'].includes(k) ? 100 : 200} value={address[k]} onChange={e => setAddress(a => ({ ...a, [k]: e.target.value }))}/>)}<Button type="submit" loading={busy}>Save address</Button></form></CardBody></Card>;
}
export default function SettingsPage() {
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/organization')));
  return (
    <>
      <PageHeader title="Organization settings" description="Basic details for your hospital or clinic." />
      <Card className="max-w-3xl">
        <CardHeader title="General" />
        <CardBody>{error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <Skeleton className="h-56" /> : <SettingsForm org={data} onSaved={refetch} />}</CardBody>
      </Card>
      {data && !error && <div className="mt-5 space-y-5"><ClinicAddress key={data._id} org={data} onSaved={refetch}/><ClinicQR org={data}/><LifecycleSettings org={data}/></div>}
    </>
  );
}
