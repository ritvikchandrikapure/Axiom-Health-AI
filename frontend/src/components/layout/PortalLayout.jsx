import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { cn } from '../../lib/cn.js';
import { Skeleton } from '../ui/States.jsx';
import { Sidebar } from './Sidebar.jsx';
import { MobilePatientNav } from './MobilePatientNav.jsx';
import { Topbar } from './Topbar.jsx';
import { FloatingHealthAssistant } from '../ai/FloatingHealthAssistant.jsx';

const KEY = 'axiom.sidebar.collapsed'; // UI preference only; nothing sensitive is stored in the browser
const readPref = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function PageFallback() {
  return <div className="space-y-4" role="status" aria-label="Loading page"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-96 max-w-full" /><Skeleton className="h-64 w-full" /></div>;
}

export function PortalLayout({ portalKey }) {
  const { identity, can } = useAuth();
  const [collapsed, setCollapsed] = useState(readPref);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  useEffect(() => { closeMobile(); }, [pathname, closeMobile]);
  useEffect(() => {
    if (!mobileOpen) return;
    const media = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (media.matches) setMobileOpen(false); };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, [mobileOpen]);
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem(KEY, c ? '0' : '1'); } catch { /* ignore */ } return !c; });

  return (
    <div className="health-portal min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">Skip to content</a>
      <Sidebar portalKey={portalKey} collapsed={collapsed} onToggle={toggle} mobileOpen={mobileOpen} onCloseMobile={closeMobile} />
      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <Topbar portalKey={portalKey} onOpenMenu={() => setMobileOpen(true)} mobileOpen={mobileOpen} />
        <main id="main" tabIndex={-1} className={cn("min-w-0 mx-auto max-w-[1440px] px-3 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8", portalKey === "patient" && "patient-mobile-content")}>
          <Suspense key={`${identity?.user?.id}:${identity?.activeOrganization?.id ?? "none"}`} fallback={<PageFallback />}><Outlet /></Suspense>
        </main>
      </div>
      {portalKey === "patient" && <MobilePatientNav identity={identity} onOpenMenu={() => setMobileOpen(true)} mobileOpen={mobileOpen} />}
      {portalKey === 'patient' && can('self:ai:use') && <FloatingHealthAssistant key={`${identity?.user?.id}:${identity?.activeOrganization?.id ?? 'none'}`} />}
    </div>
  );
}
