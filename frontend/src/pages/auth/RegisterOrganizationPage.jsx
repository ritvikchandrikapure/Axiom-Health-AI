import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Button, Checkbox, Input, InlineAlert, PasswordInput, Select } from '../../components/ui/index.js';
import { useForm } from '../../hooks/useForm.js';
import { api } from '../../lib/api.js';
import { registerOrgSchema } from '../../lib/validators.js';
import { AuthLink, AuthShell } from './AuthShell.jsx';

const TYPES = [
  { value: 'hospital', label: 'Hospital' }, { value: 'clinic', label: 'Clinic' }, { value: 'diagnostic_center', label: 'Diagnostic centre' },
  { value: 'laboratory', label: 'Laboratory' }, { value: 'pharmacy', label: 'Pharmacy' }, { value: 'other', label: 'Other' },
];

export default function RegisterOrganizationPage() {
  const [done, setDone] = useState(false);
  const form = useForm({
    schema: registerOrgSchema,
    initial: { organizationName: '', organizationType: 'hospital', ownerType: 'admin', firstName: '', lastName: '', email: '', phone: '', password: '', acceptTerms: false },
    onSubmit: async (values) => {
      await api.post('/auth/register/organization', { ...values, phone: values.phone || undefined, country: 'IN', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata' });
      setDone(true);
    },
  });

  if (done) {
    return (
      <AuthShell title="Check your email">
        <InlineAlert tone="success"><span className="flex items-start gap-2"><MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />If this email can be registered, we have sent the next steps to <strong>{form.values.email}</strong>.</span></InlineAlert>
        <p className="mt-4 text-sm text-ink-muted">Open the link in that message to verify your address, then <AuthLink to="/login">sign in</AuthLink> to set up your organization.</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell wide title="Register your hospital or clinic" subtitle={form.values.organizationType === 'clinic'
      ? 'Start a 30-day trial. Register as a clinic administrator or as a doctor running your own clinic.'
      : 'Start a 30-day trial. You become the organization admin and can invite your team afterwards.'}
      footer={<>Already registered? <AuthLink to="/login">Sign in</AuthLink></>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Organization name" required wrapperClassName="sm:col-span-2" {...form.bind('organizationName')} />
          <Select label="Organization type" options={TYPES} wrapperClassName="sm:col-span-2" {...form.bind('organizationType')}
            onChange={(event) => {
              form.setValue('organizationType', event.target.value);
              if (event.target.value !== 'clinic') form.setValue('ownerType', 'admin');
            }} />
          {form.values.organizationType === 'clinic' && (
            <Select label="I am registering as" options={[
              { value: 'admin', label: 'Clinic administrator' },
              { value: 'solo_doctor', label: 'Doctor running my own clinic' },
            ]} wrapperClassName="sm:col-span-2" hint={form.values.ownerType === 'solo_doctor'
              ? 'You will get doctor tools and clinic administration access from this account.'
              : 'You will manage the clinic and invite doctors or staff.'} {...form.bind('ownerType')} />
          )}
          <Input label="Your first name" required autoComplete="given-name" {...form.bind('firstName')} />
          <Input label="Your last name" required autoComplete="family-name" {...form.bind('lastName')} />
          <Input label="Work email" type="email" required autoComplete="email" {...form.bind('email')} />
          <Input label="Phone (optional)" type="tel" autoComplete="tel" {...form.bind('phone')} />
        </div>
        <PasswordInput label="Password" autoComplete="new-password" showRules email={form.values.email} {...form.bind('password')} />
        <Checkbox label="I agree to the terms of service and privacy policy" checked={form.values.acceptTerms} onChange={(e) => form.setValue('acceptTerms', e.target.checked)} error={form.errors.acceptTerms} />
        <Button type="submit" size="lg" className="w-full" loading={form.submitting}>Create organization</Button>
      </form>
    </AuthShell>
  );
}
