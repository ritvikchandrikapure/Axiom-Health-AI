import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, MailCheck, XCircle } from 'lucide-react';
import { Button, Input, InlineAlert, PasswordInput, Spinner } from '../../components/ui/index.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getErrorMessage } from '../../lib/api.js';
import { forgotSchema, resetSchema } from '../../lib/validators.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { AuthLink, AuthShell } from './AuthShell.jsx';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const form = useForm({
    schema: forgotSchema, initial: { email: '' },
    onSubmit: async ({ email }) => { await api.post('/auth/forgot-password', { email }); setSent(true); },
  });
  if (sent) {
    return (
      <AuthShell title="Check your email">
        <InlineAlert tone="success"><span className="flex items-start gap-2"><MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />If an account exists for <strong>{form.values.email}</strong>, a reset link is on its way. It expires in 1 hour.</span></InlineAlert>
        <p className="mt-4 text-sm"><AuthLink to="/login">Back to sign in</AuthLink></p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we will send you a link to choose a new password." footer={<AuthLink to="/login">Back to sign in</AuthLink>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <Input label="Email address" type="email" autoComplete="email" autoFocus {...form.bind('email')} />
        <Button type="submit" size="lg" className="w-full" loading={form.submitting}>Send reset link</Button>
      </form>
    </AuthShell>
  );
}

/** Serves both /reset-password and /accept-invite (same server endpoint, different wording). */
export function ResetPasswordPage({ mode = 'reset' }) {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState(false);
  const invite = mode === 'invite';
  const form = useForm({
    schema: resetSchema, initial: { password: '', confirm: '' },
    onSubmit: async ({ password }) => { await api.post('/auth/reset-password', { token, password }); setDone(true); },
  });
  if (!token) return <AuthShell title="This link is incomplete"><InlineAlert>Open the link exactly as it appears in your email, or request a new one.</InlineAlert><p className="mt-4 text-sm"><AuthLink to="/forgot-password">Request a new link</AuthLink></p></AuthShell>;
  if (done) {
    return (
      <AuthShell title={invite ? 'You are all set' : 'Password updated'}>
        <InlineAlert tone="success"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" aria-hidden />{invite ? 'Your account is ready.' : 'Your password was changed and other devices were signed out.'}</span></InlineAlert>
        <Link to="/login"><Button size="lg" className="mt-5 w-full">Continue to sign in</Button></Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={invite ? 'Accept your invitation' : 'Choose a new password'} subtitle={invite ? 'Set a password to activate your account.' : 'Pick a strong password you do not use elsewhere.'}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        <PasswordInput label="New password" autoComplete="new-password" showRules {...form.bind('password')} />
        <PasswordInput label="Confirm password" autoComplete="new-password" {...form.bind('confirm')} />
        <Button type="submit" size="lg" className="w-full" loading={form.submitting}>{invite ? 'Activate account' : 'Update password'}</Button>
      </form>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { status, reloadIdentity } = useAuth();
  const token = params.get('token');
  const [state, setState] = useState({ status: token ? 'working' : 'error', message: token ? '' : 'This link is incomplete.' });
  const started = useRef(false);
  useEffect(() => {
    if (!token || status === 'loading' || started.current) return;
    started.current = true; // React StrictMode runs effects twice in dev; the token is single-use
    api.post('/auth/verify-email', { token })
      .then(async () => {
        if (status === 'authenticated') await reloadIdentity();
        setState({ status: 'ok', message: '' });
      })
      .catch((err) => setState({ status: 'error', message: getErrorMessage(err) }));
  }, [token, status, reloadIdentity]);

  return (
    <AuthShell title="Email verification">
      {state.status === 'working' && <p className="flex items-center gap-2 text-sm text-ink-muted"><Spinner />Verifying your email…</p>}
      {state.status === 'ok' && <><InlineAlert tone="success"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" aria-hidden />Your email is verified.</span></InlineAlert><Link to="/login"><Button size="lg" className="mt-5 w-full">Continue to sign in</Button></Link></>}
      {state.status === 'error' && <><InlineAlert><span className="flex items-center gap-2"><XCircle className="h-4 w-4" aria-hidden />{state.message}</span></InlineAlert><p className="mt-4 text-sm">Sign in to request a new verification link: <AuthLink to="/login">Go to sign in</AuthLink></p></>}
    </AuthShell>
  );
}
