import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Building2, Check, ChevronDown, LogOut, Menu, ShieldCheck, UserCog } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { portalHome } from '../../config/portals.js';
import { getErrorMessage } from '../../lib/api.js';
import { cn } from '../../lib/cn.js';
import { fullName, roleLabel } from '../../lib/format.js';
import { useDismissable } from '../../hooks/useDismissable.js';
import { Avatar } from '../ui/Avatar.jsx';
import { ThemeMenu } from '../theme/ThemeControls.jsx';
import { Breadcrumbs } from './Breadcrumbs.jsx';

/** Only shown to people who belong to more than one organization. The server re-validates every switch. */
function OrgSwitcher() {
  const { identity, switchOrganization } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useDismissable(open, setOpen);
  const orgs = identity.memberships ?? [];
  if (!identity.activeOrganization) return null;
  if (orgs.length < 2) return <div className="hidden items-center gap-2 text-sm text-ink-soft md:flex"><Building2 className="h-4 w-4 text-ink-faint" aria-hidden /><span className="max-w-[14rem] truncate font-medium">{identity.activeOrganization.name}</span></div>;

  const choose = async (orgId) => {
    if (orgId === identity.activeOrganization.id) return setOpen(false);
    setBusy(true);
    try { const data = await switchOrganization(orgId); setOpen(false); navigate(portalHome(data.portal)); toast.success(`Switched to ${data.activeOrganization.name}`); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Switch organization: ${identity.activeOrganization.name}`}
        className="flex h-10 min-w-0 items-center gap-1 rounded-full border border-line bg-surface px-2 sm:gap-2 sm:px-3.5 text-sm transition hover:border-brand/40 hover:bg-brand-50">
        <Building2 className="h-4 w-4 shrink-0 text-brand" aria-hidden /><span className="org-switch-label max-w-[4rem] truncate font-medium sm:max-w-[10rem] xl:max-w-[14rem]">{identity.activeOrganization.name}</span><ChevronDown className="h-4 w-4 text-ink-faint" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="portal-popover absolute left-0 z-40 mt-2 w-72 animate-pop rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="px-3 py-2 text-xs font-medium text-ink-muted">Switch organization</p>
          {orgs.map((o) => (
            <button key={o.organizationId} role="menuitem" type="button" disabled={busy} onClick={() => choose(o.organizationId)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-brand-50 disabled:opacity-60">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{o.name}</span><span className="block text-xs text-ink-muted">{roleLabel(o.roleKey)}</span></span>
              {o.organizationId === identity.activeOrganization.id && <Check className="h-4 w-4 text-brand" aria-label="Current" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { identity, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useDismissable(open, setOpen);
  const navigate = useNavigate();
  const user = identity.user;
  const role = identity.platformRole !== 'none' ? roleLabel(identity.platformRole) : identity.roleKey ? roleLabel(identity.roleKey) : 'Patient';
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" className="flex items-center gap-2 rounded-full p-1 pr-2 transition hover:bg-surface-2">
        <Avatar person={user} />
        <span className="hidden text-left leading-tight md:block"><span className="block text-sm font-medium">{fullName(user)}</span><span className="block text-xs text-ink-muted">{role}</span></span>
        <ChevronDown className="hidden h-4 w-4 text-ink-faint md:block" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="portal-popover absolute right-0 z-40 mt-2 w-64 animate-pop rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="border-b border-line px-3 py-2.5"><p className="truncate text-sm font-medium">{fullName(user)}</p><p className="truncate text-xs text-ink-muted">{user.email}</p></div>
          <Link role="menuitem" to="/account" onClick={() => setOpen(false)} className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-brand-50"><UserCog className="h-4 w-4 text-ink-muted" aria-hidden />Account settings</Link>
          <div className="flex items-center gap-2.5 px-3 py-2 text-xs text-ink-muted"><ShieldCheck className="h-4 w-4" aria-hidden />Two-factor: {user.mfaEnabled ? 'on' : 'off'}</div>
          <Link role="menuitem" to="/install" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-brand-50">Install website & offline access</Link>
          <button role="menuitem" type="button" onClick={async () => { setOpen(false); await logout(); navigate('/login'); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-danger hover:bg-danger-50"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
        </div>
      )}
    </div>
  );
}

function TopbarTheme() {
  const { identity } = useAuth();
  return <ThemeMenu showOrganization={!!identity.activeOrganization} showSettingsLink />;
}

export function Topbar({ portalKey, onOpenMenu, mobileOpen, className }) {
  const { identity } = useAuth();
  return (
    <header className={cn('portal-topbar glass sticky top-0 z-20 flex min-h-16 items-center gap-1.5 border-b border-line px-2 sm:gap-3 sm:px-6', className)}>
      <button type="button" onClick={onOpenMenu} aria-label="Open menu" aria-expanded={!!mobileOpen} className="shrink-0 rounded-xl p-2 text-ink-soft hover:bg-surface-2 lg:hidden"><Menu className="h-5 w-5" /></button>
      <Breadcrumbs portalKey={portalKey} />
      <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-3"><OrgSwitcher />{portalKey === "patient" && identity?.activeOrganization && identity?.permissions?.includes("self:records:read") && <Link to="/patient/notifications" aria-label="Notifications" className="rounded-xl p-2 text-ink-soft hover:bg-surface-2"><Bell className="h-5 w-5" aria-hidden /></Link>}<TopbarTheme /><ProfileMenu /></div>
    </header>
  );
}
