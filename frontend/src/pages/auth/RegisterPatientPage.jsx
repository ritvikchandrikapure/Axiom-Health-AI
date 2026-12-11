import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { Button, Checkbox, Input, InlineAlert, PasswordInput, Select } from '../../components/ui/index.js';
import { useForm } from '../../hooks/useForm.js';
import { api } from '../../lib/api.js';
import { registerPatientSchema } from '../../lib/validators.js';
import { AuthLink, AuthShell } from './AuthShell.jsx';

const GENDERS = [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }, { value: 'unknown', label: 'Prefer not to say' }];

export default function RegisterPatientPage() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const form = useForm({
    schema: registerPatientSchema,
    initial: { organizationSlug: params.get('org') ?? '', firstName: '', lastName: '', email: '', phone: '', dateOfBirth: '', gender: 'unknown', password: '', acceptTerms: false },
    onSubmit: async (values) => {
      await api.post('/auth/register/patient', { ...values, organizationSlug: values.organizationSlug || undefined, dateOfBirth: values.dateOfBirth || undefined, phone: values.phone || undefined });
      setDone(true);
    },
  });

  if (done) {
    return (
      <AuthShell title="Registration request received">
        <InlineAlert tone="success"><span className="flex items-start gap-2"><MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />If this email can be registered, your account setup has been accepted.</span></InlineAlert>
        <p className="mt-4 text-sm text-ink-muted">If email verification is required, use the link sent to <strong>{form.values.email}</strong>. Then <AuthLink to="/login">sign in</AuthLink>{form.values.organizationSlug ? '.' : ' and explore hospitals and clinics to book care.'}</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell wide title="Create your patient account" subtitle="Create one account and choose any registered hospital or clinic when booking care."
      footer={<>Already have an account? <Link className="font-medium text-brand hover:underline" to="/login" state={{ from: params.get('org') ? `/clinic/join?org=${encodeURIComponent(params.get('org'))}` : '/patient' }}>Sign in</Link></>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Hospital or clinic code (optional)" wrapperClassName="sm:col-span-2" hint="If you have a code, enter it now. Otherwise, leave it blank and browse providers after signing in." {...form.bind('organizationSlug')} />
          <Input label="First name" required autoComplete="given-name" {...form.bind('firstName')} />
          <Input label="Last name" required autoComplete="family-name" {...form.bind('lastName')} />
          {form.values.organizationSlug && <>
            <Input label="Date of birth" type="date" required autoComplete="bday" max={new Date().toISOString().slice(0, 10)} {...form.bind('dateOfBirth')} />
            <Select label="Gender" options={GENDERS} {...form.bind('gender')} />
          </>}
          <Input label="Email" type="email" required autoComplete="email" {...form.bind('email')} />
          <Input label="Phone (optional)" type="tel" autoComplete="tel" {...form.bind('phone')} />
        </div>
        <PasswordInput label="Password" autoComplete="new-password" showRules email={form.values.email} {...form.bind('password')} />
        <Checkbox label="I agree to the terms of service and privacy policy" checked={form.values.acceptTerms} onChange={(e) => form.setValue('acceptTerms', e.target.checked)} error={form.errors.acceptTerms} />
        <Button type="submit" size="lg" className="w-full" loading={form.submitting}>Create account</Button>
      </form>
    </AuthShell>
  );
}
