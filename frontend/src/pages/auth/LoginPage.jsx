import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { Button, Input, InlineAlert, PasswordInput } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { portalHome } from '../../config/portals.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getErrorCode, getErrorMessage } from '../../lib/api.js';
import { loginSchema, mfaSchema } from '../../lib/validators.js';
import { AuthLink, AuthShell } from './AuthShell.jsx';

export default function LoginPage() {
  const { login, completeMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [mfaToken, setMfaToken] = useState(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const deletionScheduled = new URLSearchParams(location.search).get('deletionScheduled');

  const goHome = (identity) => {
    if (identity.accountReactivated) toast.success('Account reactivated. Scheduled deletion has been cancelled.');
    const home = portalHome(identity.portal);
    const from = location.state?.from;
    navigate(from && (from.startsWith(home) || (identity.portal === 'patient' && from.startsWith('/clinic/join?org='))) ? from : home, { replace: true });
  };

  const form = useForm({
    schema: loginSchema, initial: { email: '', password: '' },
    onSubmit: async ({ email, password }) => {
      setNeedsVerification(false);
      try {
        const res = await login(email, password);
        if (res.mfaRequired) setMfaToken(res.mfaToken); else goHome(res.identity);
      } catch (err) {
        if (getErrorCode(err) === 'EMAIL_NOT_VERIFIED') setNeedsVerification(true);
        throw err;
      }
    },
  });

  const mfa = useForm({
    schema: mfaSchema, initial: { code: '' },
    onSubmit: async ({ code }) => { goHome(await completeMfa(mfaToken, code)); },
  });

  const resend = async () => {
    try { await api.post('/auth/resend-verification', { email: form.values.email }); toast.success('If that account needs verifying, a new link is on its way.'); }
    catch (err) { toast.error(getErrorMessage(err)); }
  };

  if (mfaToken) {
    return (
      <AuthShell title="Two-factor verification" subtitle="Enter the 6-digit code from your authenticator app, or one of your backup codes.">
        <form onSubmit={mfa.handleSubmit} noValidate className="space-y-4">
          {mfa.formError && <InlineAlert>{mfa.formError}</InlineAlert>}
          <Input label="Verification code" autoComplete="one-time-code" inputMode="numeric" autoFocus {...mfa.bind('code')} />
          <Button type="submit" size="lg" className="w-full" loading={mfa.submitting}>Verify and sign in</Button>
          <Button variant="ghost" className="w-full" icon={ArrowLeft} onClick={() => setMfaToken(null)}>Use a different account</Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Sign in" subtitle="Welcome back. Sign in to your AXIOM HealthAI workspace."
      footer={<>New organization? <AuthLink to="/register/organization">Register your hospital or clinic</AuthLink><br />Patient? <AuthLink to="/register/patient">Create a patient account</AuthLink><br /><AuthLink to="/install">Install HealthAI website</AuthLink></>}>
      <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
        {deletionScheduled && <InlineAlert tone="info">Your account is deactivated and scheduled for deletion on {new Date(deletionScheduled).toLocaleDateString()}. Sign in within 30 days to cancel deletion and reactivate it.</InlineAlert>}
        {needsVerification && (
          <InlineAlert tone="info"><span className="flex items-start gap-2"><MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>We sent a verification link to your email. <button type="button" onClick={resend} className="font-medium underline">Send it again</button></span></span></InlineAlert>
        )}
        <Input label="Email address" type="email" autoComplete="username" autoFocus {...form.bind('email')} />
        <PasswordInput label="Password" autoComplete="current-password" {...form.bind('password')} />
        <div className="flex justify-end text-sm"><AuthLink to="/forgot-password">Forgot password?</AuthLink></div>
        <Button type="submit" size="lg" className="w-full" loading={form.submitting}>Sign in</Button>
      </form>
    </AuthShell>
  );
}
