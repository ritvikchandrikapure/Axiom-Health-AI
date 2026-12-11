import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { KeyRound, Laptop, LogOut, MailCheck, Pencil, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, EmptyState, ErrorState, Input, InlineAlert, Modal, PageHeader, PasswordInput, Skeleton, StatusBadge } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useForm } from '../../hooks/useForm.js';
import { api, getErrorMessage, setAccessToken, unwrap } from '../../lib/api.js';
import { formatDateTime, fullName, parseUserAgent, roleLabel } from '../../lib/format.js';
import { changePasswordSchema, mfaSchema } from '../../lib/validators.js';
import { z } from 'zod';
import { AppearanceCard } from '../../components/theme/ThemeControls.jsx';

function ProfileCard() {
  const { identity, reloadIdentity } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const u = identity.user;
  const role = identity.platformRole !== 'none' ? roleLabel(identity.platformRole) : roleLabel(identity.roleKey);
  const emailChanged = (formEmail) => formEmail.trim().toLowerCase() !== identity.user.email.toLowerCase();
  const schema = z.object({
    firstName: z.string().trim().min(1, 'Required').max(80),
    lastName: z.string().trim().min(1, 'Required').max(80),
    email: z.string().trim().email('Enter a valid email address').max(254).transform((value) => value.toLowerCase()),
    currentPassword: z.string().max(128).optional(),
  }).superRefine((values, ctx) => {
    if (emailChanged(values.email) && !values.currentPassword) {
      ctx.addIssue({ code: 'custom', path: ['currentPassword'], message: 'Enter your current password to change email' });
    }
  });
  const form = useForm({
    schema, initial: { firstName: u.firstName, lastName: u.lastName, email: u.email, currentPassword: '' },
    onSubmit: async (values) => {
      const changingEmail = emailChanged(values.email);
      const data = unwrap(await api.patch('/auth/profile', {
        ...values, currentPassword: changingEmail ? values.currentPassword : undefined,
      }));
      if (data.accessToken) setAccessToken(data.accessToken);
      await reloadIdentity();
      form.setValues({ firstName: values.firstName, lastName: values.lastName, email: values.email, currentPassword: '' });
      form.setFormError(null);
      setEditing(false);
      if (!changingEmail) toast.success('Profile updated.');
      else if (data.emailVerificationSent) toast.success(`Email changed. Verification link sent to ${values.email}.`);
      else toast.error('Email changed, but the verification message could not be sent. Try resending the link.');
    },
  });
  const closeEditor = () => {
    form.setValues({ firstName: u.firstName, lastName: u.lastName, email: u.email, currentPassword: '' });
    form.setFormError(null);
    setEditing(false);
  };
  const resendVerification = async () => {
    try {
      await api.post('/auth/resend-verification', { email: u.email });
      toast.success('If that email needs verification, a link is on its way.');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const rows = [['Role', role], ['Organization', identity.activeOrganization?.name ?? 'Platform-wide'], ['Last sign-in', formatDateTime(u.lastLoginAt)]];
  return (
    <Card>
      <CardHeader title="Profile" description="Update your account name and email. Your organization role is managed separately."
        action={<Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>Edit profile</Button>} />
      <CardBody>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div><dt className="text-xs text-ink-muted">Name</dt><dd className="text-sm font-medium">{fullName(u)}</dd></div>
          <div>
            <dt className="text-xs text-ink-muted">Email</dt>
            <dd className="flex flex-wrap items-center gap-2 text-sm font-medium">{u.email}{!u.emailVerified && <Badge tone="warning">Not verified</Badge>}</dd>
            {!u.emailVerified && <Button variant="ghost" size="sm" icon={MailCheck} className="mt-1" onClick={resendVerification}>Send verification link</Button>}
          </div>
          {rows.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-muted">{k}</dt><dd className="text-sm font-medium">{v}</dd></div>)}
        </dl>
      </CardBody>
      <Modal open={editing} onClose={form.submitting ? undefined : closeEditor} dismissible={!form.submitting} title="Edit profile" size="sm"
        description="Email changes take effect immediately. We will send a verification link to the new address."
        footer={<><Button variant="secondary" onClick={closeEditor} disabled={form.submitting}>Cancel</Button><Button onClick={form.handleSubmit} loading={form.submitting}>Save profile</Button></>}>
        <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
          {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
          <Input label="First name" required autoComplete="given-name" {...form.bind('firstName')} />
          <Input label="Last name" required autoComplete="family-name" {...form.bind('lastName')} />
          <Input label="Email" type="email" required autoComplete="email" {...form.bind('email')} />
          {emailChanged(form.values.email) && <PasswordInput label="Current password" required autoComplete="current-password" {...form.bind('currentPassword')} />}
        </form>
      </Modal>
    </Card>
  );
}

function PasswordCard() {
  const toast = useToast();
  const { identity } = useAuth();
  const form = useForm({
    schema: changePasswordSchema, initial: { currentPassword: '', newPassword: '' },
    onSubmit: async (values, { reset }) => {
      const data = unwrap(await api.post('/auth/change-password', values));
      setAccessToken(data.accessToken);
      reset();
      toast.success('Password changed. Other devices were signed out.');
    },
  });
  return (
    <Card>
      <CardHeader title="Password" description="Changing it signs you out of every other device." />
      <CardBody>
        <form onSubmit={form.handleSubmit} noValidate className="max-w-md space-y-4">
          {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
          <PasswordInput label="Current password" autoComplete="current-password" {...form.bind('currentPassword')} />
          <PasswordInput label="New password" autoComplete="new-password" showRules email={identity.user.email} {...form.bind('newPassword')} />
          <Button type="submit" icon={KeyRound} loading={form.submitting}>Change password</Button>
        </form>
      </CardBody>
    </Card>
  );
}

const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
const disableSchema = z.object({ password: z.string().min(1, 'Enter your password'), code: mfaSchema.shape.code });

function MfaCard() {
  const { identity, reloadIdentity } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState(null);
  const [backupCodes, setBackupCodes] = useState(null);
  const [disabling, setDisabling] = useState(false);
  const [starting, setStarting] = useState(false);
  const enabled = identity.user.mfaEnabled;

  const start = async () => {
    setStarting(true);
    try { setSetup(unwrap(await api.post('/auth/mfa/setup'))); } catch (err) { toast.error(getErrorMessage(err)); } finally { setStarting(false); }
  };
  const enableForm = useForm({
    schema: codeSchema, initial: { code: '' },
    onSubmit: async ({ code }) => {
      const data = unwrap(await api.post('/auth/mfa/enable', { code }));
      setSetup(null); setBackupCodes(data.backupCodes); await reloadIdentity(); toast.success('Two-factor authentication is on.');
    },
  });
  const disableForm = useForm({
    schema: disableSchema, initial: { password: '', code: '' },
    onSubmit: async (values) => { await api.post('/auth/mfa/disable', values); setDisabling(false); await reloadIdentity(); toast.success('Two-factor authentication is off.'); },
  });

  return (
    <Card>
      <CardHeader title="Two-factor authentication" description="Require a code from an authenticator app whenever you sign in."
        action={enabled ? <Badge tone="success">On</Badge> : <Badge>Off</Badge>} />
      <CardBody>
        {!enabled && !setup && <Button icon={ShieldCheck} onClick={start} loading={starting}>Set up two-factor</Button>}
        {!enabled && setup && (
          <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
            <div className="w-fit rounded-xl border border-line bg-white p-3"><QRCodeSVG value={setup.otpauthUrl} size={156} marginSize={0} aria-label="Authenticator QR code" /></div>
            <form onSubmit={enableForm.handleSubmit} noValidate className="max-w-sm space-y-3">
              <p className="text-sm text-ink-soft">Scan the QR with an authenticator app, or enter this key manually:</p>
              <code className="block break-all rounded-lg bg-page px-3 py-2 text-xs font-medium tracking-wider">{setup.secret}</code>
              {enableForm.formError && <InlineAlert>{enableForm.formError}</InlineAlert>}
              <Input label="6-digit code" inputMode="numeric" autoComplete="one-time-code" {...enableForm.bind('code')} />
              <div className="flex gap-2"><Button type="submit" loading={enableForm.submitting}>Turn on</Button><Button variant="ghost" onClick={() => setSetup(null)}>Cancel</Button></div>
            </form>
          </div>
        )}
        {enabled && <Button variant="secondary" onClick={() => setDisabling(true)}>Turn off two-factor</Button>}
      </CardBody>

      <Modal open={Boolean(backupCodes)} onClose={() => setBackupCodes(null)} title="Save your backup codes" dismissible={false}
        description="Each code works once if you lose access to your authenticator. They will not be shown again."
        footer={<Button onClick={() => setBackupCodes(null)}>I have saved them</Button>}>
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm">{backupCodes?.map((c) => <li key={c} className="rounded-lg bg-page px-3 py-2 text-center tracking-wider">{c}</li>)}</ul>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigator.clipboard?.writeText(backupCodes.join('\n')).then(() => toast.success('Copied to clipboard'))}>Copy codes</Button>
      </Modal>

      <Modal open={disabling} onClose={() => setDisabling(false)} title="Turn off two-factor?" size="sm"
        description="Confirm with your password and a current code."
        footer={<><Button variant="secondary" onClick={() => setDisabling(false)}>Cancel</Button><Button variant="danger" onClick={disableForm.handleSubmit} loading={disableForm.submitting}>Turn off</Button></>}>
        <form onSubmit={disableForm.handleSubmit} noValidate className="space-y-4">
          {disableForm.formError && <InlineAlert>{disableForm.formError}</InlineAlert>}
          <PasswordInput label="Password" {...disableForm.bind('password')} />
          <Input label="Authenticator or backup code" autoComplete="one-time-code" {...disableForm.bind('code')} />
        </form>
      </Modal>
    </Card>
  );
}

function SessionsCard() {
  const toast = useToast();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/auth/sessions')));
  const [revoking, setRevoking] = useState(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const revoke = async () => {
    setBusy(true);
    try { await api.delete(`/auth/sessions/${revoking.id}`); toast.success('Device signed out'); setRevoking(null); refetch(); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); }
  };
  const signOutEverywhere = async () => {
    setBusy(true);
    try { await api.post('/auth/logout-all'); await logout(); navigate('/login'); } catch (err) { toast.error(getErrorMessage(err)); setBusy(false); }
  };

  return (
    <Card>
      <CardHeader title="Signed-in devices" description="Sign out any device you do not recognise."
        action={<Button variant="secondary" size="sm" icon={LogOut} onClick={() => setConfirmAll(true)}>Sign out everywhere</Button>} />
      {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <div className="space-y-3 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : (
        <ul className="divide-y divide-line">
          {data.map((s) => (
            <li key={s.id} className="flex items-center gap-4 px-5 py-3.5">
              {/iPhone|Android/.test(s.userAgent ?? '') ? <Smartphone className="h-5 w-5 text-ink-muted" aria-hidden /> : <Laptop className="h-5 w-5 text-ink-muted" aria-hidden />}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{parseUserAgent(s.userAgent)} {s.current && <Badge tone="brand" className="ml-1.5">This device</Badge>}</p><p className="text-xs text-ink-muted">{s.ip} · last active {formatDateTime(s.lastUsedAt)}</p></div>
              {!s.current && <Button variant="ghost" size="sm" onClick={() => setRevoking(s)}>Sign out</Button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={Boolean(revoking)} onClose={() => setRevoking(null)} onConfirm={revoke} loading={busy} title="Sign out this device?" confirmLabel="Sign out" tone="danger"
        message={revoking ? `${parseUserAgent(revoking.userAgent)} will need to sign in again.` : ''} />
      <ConfirmDialog open={confirmAll} onClose={() => setConfirmAll(false)} onConfirm={signOutEverywhere} loading={busy} title="Sign out everywhere?" confirmLabel="Sign out everywhere" tone="danger"
        message="Every device, including this one, will be signed out." />
    </Card>
  );
}

function HistoryCard() {
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/auth/login-history')));
  return (
    <Card>
      <CardHeader title="Recent sign-in activity" description="Review failed attempts and new devices." />
      {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <div className="p-5"><Skeleton className="h-24" /></div> : !data.length ? <EmptyState title="No activity yet" /> : (
        <ul className="divide-y divide-line">
          {data.map((h) => (
            <li key={h._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <StatusBadge status={h.outcome === 'mfa_required' ? 'invited' : h.outcome} />
              <span className="min-w-0 flex-1 truncate text-ink-soft">{parseUserAgent(h.userAgent)} · {h.ip}{h.isNewDevice && ' · new device'}</span>
              <time className="text-xs text-ink-muted" dateTime={h.createdAt}>{formatDateTime(h.createdAt)}</time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AccountDeletionCard() {
  const { identity, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const canDelete = identity.portal === 'patient' || identity.portal === 'doctor'
    || identity.roleKey === 'patient' || identity.roleKey === 'doctor'
    || identity.memberships.some((membership) => ['patient', 'doctor'].includes(membership.roleKey));
  const form = useForm({
    schema: z.object({ password: z.string().min(1, 'Enter your password').max(128) }),
    initial: { password: '' },
    onSubmit: async ({ password }) => {
      const data = unwrap(await api.delete('/auth/account', { data: { password } }));
      setOpen(false);
      await logout();
      navigate(`/login?deletionScheduled=${encodeURIComponent(data.deletionScheduledAt)}`, { replace: true });
    },
  });
  if (!canDelete) return null;

  return (
    <Card>
      <CardHeader title="Deactivate account" description="This applies to your patient or doctor account across all organizations." />
      <CardBody>
        <p className="mb-4 max-w-2xl text-sm text-ink-muted">Access ends now. Sign in within 30 days to cancel; after that your login data is deleted. Clinic-held records stay with the clinic.</p>
        <Button variant="danger" icon={Trash2} onClick={() => setOpen(true)}>Deactivate account</Button>
      </CardBody>
      <Modal open={open} onClose={() => setOpen(false)} title="Deactivate your account?" size="sm"
        description="You will be signed out on every device. Enter your password to continue."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={form.submitting}>Cancel</Button><Button variant="danger" icon={Trash2} onClick={form.handleSubmit} loading={form.submitting}>Deactivate</Button></>}>
        <form onSubmit={form.handleSubmit} noValidate className="space-y-4">
          {form.formError && <InlineAlert>{form.formError}</InlineAlert>}
          <PasswordInput label="Password" autoComplete="current-password" {...form.bind('password')} />
        </form>
      </Modal>
    </Card>
  );
}

export default function AccountPage() {
  const { identity } = useAuth();
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Account settings" description="Your profile, how the app looks, and how you sign in." />
      <ProfileCard /><AppearanceCard showOrganization={!!identity.activeOrganization} /><PasswordCard /><MfaCard /><SessionsCard /><HistoryCard /><AccountDeletionCard />
    </div>
  );
}
