import PatientDashboard from './PatientDashboard.jsx';
import { PatientJourney } from '../../components/journey/Journey.jsx';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Building2, CalendarDays, Clock3, FileText, HeartPulse, PhoneCall, ShieldAlert, ShieldCheck, UserRound } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Input, InlineAlert, PageHeader, Select, Skeleton } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useForm } from '../../hooks/useForm.js';
import { api, unwrap, sharedGet } from '../../lib/api.js';
import { ageFrom, formatDate, formatDayTz, formatTime, fullName } from '../../lib/format.js';
import { joinOrganizationSchema, pastDateSchema } from '../../lib/validators.js';
import { z } from 'zod';

export function PatientHome() { return <PatientDashboard />; }

export function PatientClinicHome() {
  const { identity } = useAuth();
  return identity.activeOrganization ? <LinkedPatientHome key={identity.activeOrganization.id} /> : <div className="space-y-6"><JoinClinicHome identity={identity} /><EmergencyHelp /></div>;
}

function JoinClinicHome({ identity }) {
  return (
    <>
      <PageHeader title={`Welcome, ${identity.user.firstName}`} description="Your clinic-specific care records will appear here when you choose a provider." />
      <Card className="max-w-2xl">
        <CardHeader title="Optional clinic code" />
        <CardBody>
          <p className="mb-5 text-sm text-ink-muted">Browse providers to book, or enter a clinic code if you have one.</p>
          <Link to="/patient/hospitals" className="mb-5 inline-flex rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white">Explore hospitals & clinics</Link><JoinClinicForm />
        </CardBody>
      </Card>
    </>
  );
}

function JoinClinicForm() {
  const { joinOrganization } = useAuth();
  const toast = useToast();
  const form = useForm({
    schema: joinOrganizationSchema,
    initial: { organizationSlug: '' },
    onSubmit: async (values) => {
      await joinOrganization(values);
      toast.success('Your account is now connected to the clinic.');
    },
  });
  return (
    <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
      {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
      <Input label="Hospital or clinic code" required hint="Get this code from your hospital or clinic." {...form.bind('organizationSlug')} />
      <Button type="submit" loading={form.submitting}>Connect clinic</Button>
    </form>
  );
}

function LinkedPatientHome() {
  const { identity } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await sharedGet('/patients/me')));
  const next = useAsync(async () => unwrap(await sharedGet('/me/appointments', { params: { when: 'upcoming', limit: 1 } })));
  const tz = identity.activeOrganization.timezone;
  return (
    <div className="space-y-6">
      <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-brand-fill to-brand-fill-2 px-6 py-8 text-white shadow-brand sm:px-10 sm:py-11">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border-[32px] border-white/10" aria-hidden />
        <div className="pointer-events-none absolute -bottom-28 right-40 h-56 w-56 rounded-full bg-white/5" aria-hidden />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium tracking-wide text-white/90">
            <HeartPulse className="h-4 w-4" aria-hidden /> Your health, one place
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Welcome back, {identity.user.firstName}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/80 sm:text-base">Manage appointments, find your medical records and get support from your care team.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/patient/appointments" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-brand-fill shadow-sm transition hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <CalendarDays className="h-4 w-4" aria-hidden /> Book an appointment
            </Link>
            <Link to="/patient/assistant" className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <Bot className="h-4 w-4" aria-hidden /> Health assistant <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <PatientJourney />
      <Card><CardHeader title="Preventive healthcare" description="Stay on top of medicine reminders, checkups, vaccination and self-reported health readings."/><CardBody><Link to="/patient/preventive" className="inline-flex flex-wrap items-center gap-2 text-sm font-semibold text-brand hover:underline"><HeartPulse className="h-5 w-5" aria-hidden /> Open preventive healthcare <ArrowRight className="h-4 w-4" aria-hidden /></Link></CardBody></Card>
      <EmergencyHelp />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.9fr)]">
        <Card className="overflow-hidden">
          <CardHeader title="Your next appointment" description="Keep track of your upcoming care." action={<Link to="/patient/appointments" className="text-sm font-medium text-brand hover:underline">All appointments</Link>} />
          <CardBody>
            {next.loading ? <Skeleton className="h-20" /> : next.error ? <ErrorState message={next.error} onRetry={next.refetch} /> : next.data?.length ? (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand"><CalendarDays className="h-7 w-7" aria-hidden /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold">{formatDayTz(next.data[0].start, tz)}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted"><Clock3 className="h-4 w-4" aria-hidden />{formatTime(next.data[0].start, tz)} <span aria-hidden>·</span> {next.data[0].doctorName}</p>
                </div>
                <Link to="/patient/appointments" className="inline-flex items-center gap-1 self-start text-sm font-semibold text-brand hover:underline sm:self-center">View details <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-ink-muted"><CalendarDays className="h-7 w-7" aria-hidden /></div>
                <div className="min-w-0 flex-1"><p className="font-semibold">Nothing booked yet</p><p className="mt-1 text-sm text-ink-muted">When you’re ready, find a doctor and choose a time that works for you.</p></div>
                <Link to="/patient/appointments" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">Book now <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Your care provider" description="Your linked clinic and patient details." />
          <CardBody>
            <div className="flex items-center gap-3 rounded-xl bg-brand-50/70 p-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-brand shadow-sm"><Building2 className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><span className="block text-xs text-ink-muted">Connected clinic</span><span className="block truncate text-sm font-semibold">{identity.activeOrganization.name}</span></span>
            </div>
            {error ? <div className="mt-4"><ErrorState message={error} onRetry={refetch} /></div> : loading ? <Skeleton className="mt-4 h-14" /> : (
              <dl className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-line p-3"><dt className="text-xs text-ink-muted">Medical record no.</dt><dd className="mt-1 truncate font-mono text-sm font-medium">{data.mrn}</dd></div>
                <div className="rounded-lg border border-line p-3"><dt className="text-xs text-ink-muted">Age</dt><dd className="mt-1 text-sm font-medium">{ageFrom(data.dateOfBirth) ?? 'Not added'}</dd></div>
              </dl>
            )}
            <Link to="/patient/profile" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"><UserRound className="h-4 w-4" aria-hidden /> Review my profile</Link>
          </CardBody>
        </Card>
      </div>

      <section aria-labelledby="patient-quick-actions">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div><h2 id="patient-quick-actions" className="text-lg font-semibold">Quick actions</h2><p className="mt-1 text-sm text-ink-muted">Get to the things you use most.</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <QuickAction to="/patient/appointments" icon={CalendarDays} title="Appointments" description="Book or manage a visit." />
          <QuickAction to="/patient/records" icon={FileText} title="Medical records" description="View your records and prescriptions." />
          <QuickAction to="/patient/assistant" icon={Bot} title="Health assistant" description="Ask a general health question." />
          <QuickAction to="/patient/profile" icon={UserRound} title="My profile" description="Review your contact details." />
        </div>
      </section>
    </div>
  );
}

function QuickAction({ to, icon: Icon, title, description }) {
  return (
    <Link to={to} className="card card-interactive group p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand transition group-hover:bg-brand-fill group-hover:text-white"><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="mt-3 flex items-center justify-between gap-2 text-sm font-semibold">{title}<ArrowRight className="h-4 w-4 text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden /></span>
      <span className="mt-1 block text-xs leading-5 text-ink-muted">{description}</span>
    </Link>
  );
}

function EmergencyHelp() {
  const contacts = [
    { number: '112', title: 'Emergency response', description: 'For immediate danger or urgent emergency help.', icon: ShieldAlert },
    { number: '108', title: 'Ambulance', description: 'Call for ambulance and urgent medical transport.', icon: HeartPulse },
    { number: '14416', title: 'Tele-MANAS', description: '24×7 mental-health support in India.', icon: PhoneCall },
  ];
  return (
    <section aria-labelledby="emergency-help-title" className="overflow-hidden rounded-2xl border border-red-200 bg-red-50/80 dark:border-red-400/25 dark:bg-red-500/10">
      <div className="flex flex-col gap-2 border-b border-red-200 px-5 dark:border-red-400/20 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300"><ShieldAlert className="h-5 w-5" aria-hidden /></span>
          <div><h2 id="emergency-help-title" className="font-semibold text-red-950 dark:text-red-100">Emergency & safety</h2><p className="text-sm text-red-800/80 dark:text-red-200/80">Keep these helplines handy. If someone is in immediate danger, call 112.</p></div>
        </div>
        <span className="w-fit rounded-full border border-red-200 bg-white/70 px-3 py-1 text-xs font-medium text-red-800 dark:border-red-400/25 dark:bg-white/5 dark:text-red-200">India helplines</span>
      </div>
      <div className="px-5 pt-4"><Link to="/patient/emergency" className="inline-flex rounded-full bg-red-700 px-5 py-3 text-sm font-semibold text-white">Open emergency center</Link></div>
      <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
        {contacts.map(({ number, title, description, icon: Icon }) => (
          <a key={number} href={`tel:${number}`} className="group flex items-start gap-3 rounded-xl border border-red-200/80 bg-surface p-4 transition hover:border-red-300 hover:shadow-sm dark:border-red-400/25 dark:hover:border-red-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-xs font-medium text-ink-muted">{title}</span>
              <span className="mt-0.5 block text-xl font-bold tracking-wide text-red-800 dark:text-red-200">{number}</span>
              <span className="mt-1 block text-xs leading-5 text-ink-muted">{description}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300">Tap to call <PhoneCall className="h-3.5 w-3.5" aria-hidden /></span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

const BLOOD = ['unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((v) => ({ value: v, label: v === 'unknown' ? 'Unknown' : v }));
const schema = z.object({
  dateOfBirth: z.preprocess((value) => value === '' ? undefined : value, pastDateSchema.optional()),
  phone: z.string().trim().regex(/^(\+?[0-9 ()-]{7,20})?$/, 'Enter a valid phone number'),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']),
  city: z.string().trim().max(100), emergencyName: z.string().trim().max(120), emergencyRelationship: z.string().trim().max(60),
  emergencyPhone: z.string().trim().regex(/^(\+?[0-9 ()-]{7,20})?$/, 'Enter a valid phone number'),
});

function ProfileForm({ patient, onSaved }) {
  const toast = useToast();
  const form = useForm({
    schema,
    initial: { dateOfBirth: '', phone: patient.phone ?? '', bloodGroup: patient.bloodGroup, city: patient.address?.city ?? '', emergencyName: patient.emergencyContact?.name ?? '', emergencyRelationship: patient.emergencyContact?.relationship ?? '', emergencyPhone: patient.emergencyContact?.phone ?? '' },
    onSubmit: async (v) => {
      await api.patch('/patients/me', {
        ...(v.dateOfBirth && !patient.dateOfBirth ? { dateOfBirth: v.dateOfBirth } : {}),
        phone: v.phone || undefined, bloodGroup: v.bloodGroup,
        address: { city: v.city }, emergencyContact: { name: v.emergencyName, relationship: v.emergencyRelationship, phone: v.emergencyPhone || undefined },
      });
      toast.success('Profile updated'); onSaved();
    },
  });
  return (
    <form onSubmit={form.handleSubmit} noValidate className="space-y-5">
      {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
      <div className="grid gap-4 rounded-xl border border-line bg-page/70 p-4 sm:grid-cols-2">
        {!patient.dateOfBirth && <Input label="Date of birth (optional)" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} hint="You can add this later. Contact your clinic if your date of birth is already on file and needs correction." wrapperClassName="sm:col-span-2" {...form.bind('dateOfBirth')} />}
        <Input label="Phone number" type="tel" autoComplete="tel" {...form.bind('phone')} />
        <Select label="Blood group" options={BLOOD} {...form.bind('bloodGroup')} />
        <Input label="City" autoComplete="address-level2" wrapperClassName="sm:col-span-2" {...form.bind('city')} />
      </div>
      <fieldset className="rounded-xl border border-red-200 bg-red-50/50 p-4 dark:border-red-400/25 dark:bg-red-500/10">
        <legend className="px-2 text-sm font-semibold text-red-900 dark:text-red-200"><span className="inline-flex items-center gap-2"><ShieldAlert className="h-4 w-4" aria-hidden /> Emergency contact</span></legend>
        <p className="mb-4 text-sm text-red-900/70 dark:text-red-200/70">A trusted person the clinic can contact if needed.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Contact name" autoComplete="name" {...form.bind('emergencyName')} />
          <Input label="Relationship" {...form.bind('emergencyRelationship')} />
          <Input label="Phone number" type="tel" autoComplete="tel" {...form.bind('emergencyPhone')} />
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-ink-muted">Your details are stored with your clinic profile.</p>
        <Button type="submit" icon={ShieldCheck} loading={form.submitting}>Save changes</Button>
      </div>
    </form>
  );
}

export function PatientProfile() {
  const { identity } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await sharedGet('/patients/me')));
  return (
    <>
      <PageHeader title="My profile" description="Manage your personal, contact and emergency details." />
      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : loading ? <Skeleton className="h-72 max-w-3xl" /> : (
        <div className="grid gap-6 xl:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.6fr)]">
          <Card className="h-fit overflow-hidden">
            <div className="bg-gradient-to-br from-brand-fill to-brand-fill-2 p-6 text-white">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/25 bg-white/15 text-2xl font-semibold shadow-sm">
                {[data.firstName, data.lastName].filter(Boolean).map((part) => part[0]).join('').toUpperCase() || 'P'}
              </span>
              <p className="mt-5 text-xs font-medium text-white/75">Patient profile</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight">{fullName(data)}</h2>
              <p className="mt-1 flex items-center gap-2 text-sm text-white/80"><Building2 className="h-4 w-4" aria-hidden />{identity.activeOrganization?.name ?? 'Clinic patient'}</p>
            </div>
            <CardBody className="space-y-3">
              <ProfileFact icon={UserRound} label="Date of birth" value={data.dateOfBirth ? formatDate(data.dateOfBirth) : 'Not added'} />
              <ProfileFact icon={HeartPulse} label="Age" value={ageFrom(data.dateOfBirth) != null ? `${ageFrom(data.dateOfBirth)} years` : 'Not added'} />
              <ProfileFact icon={FileText} label="Medical record number" value={data.mrn} mono />
              <ProfileFact icon={CalendarDays} label="Registered" value={formatDate(data.createdAt)} />
            </CardBody>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Contact & safety details" description="Keep your contact information and emergency contact up to date." />
            <CardBody><ProfileForm patient={data} onSaved={refetch} /></CardBody>
          </Card>
        </div>
      )}
    </>
  );
}

function ProfileFact({ icon: Icon, label, value, mono = false }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line p-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand"><Icon className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0"><span className="block text-xs text-ink-muted">{label}</span><span className={`mt-0.5 block truncate text-sm font-medium ${mono ? 'font-mono' : ''}`}>{value}</span></span>
    </div>
  );
}
