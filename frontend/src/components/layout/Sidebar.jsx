import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight, X, Search, HeartPulse, ChevronDown } from 'lucide-react';
import { PORTALS, SHOW_PLANNED } from '../../config/portals.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { cn } from '../../lib/cn.js';
import { hasAny } from '../../lib/permissions.js';
import { groupNavigation } from '../../lib/navigationLayout.js';
import { Logo } from '../brand/Logo.jsx';

export function navItemsFor(portalKey, identity) {
  const portal = PORTALS[portalKey];
  return portal.nav
    .filter((i) => (i.planned ? SHOW_PLANNED : (!i.requiresOrganization || identity.activeOrganization) && hasAny(identity, i.permission ? [i.permission] : [])))
    .map((i) => ({ ...i, href: i.planned ? `${portal.base}/planned/${i.slug}` : `${portal.base}${i.to}` }));
}

function Item({ item, collapsed, onNavigate }) {
  const Icon = item.icon;
  const base = 'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200';
  return (
    <NavLink to={item.href} end={item.end || false} onClick={onNavigate} title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) => cn(base, isActive ? 'nav-active-bar bg-white/[0.09] text-white ring-1 ring-inset ring-white/10' : 'text-navy-300 hover:bg-white/[0.06] hover:text-white', item.planned && 'opacity-60')}>
      {({ isActive }) => (
        <>
          <Icon className={cn('h-[19px] w-[19px] shrink-0 transition-transform duration-200', !isActive && 'group-hover:scale-110')} aria-hidden />
          {!collapsed && <span className="truncate">{item.label}</span>}
          {!collapsed && item.planned && <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-navy-300">Phase {item.planned}</span>}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ portalKey, collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const { identity } = useAuth();
  const mobileRef = useRef(null);
  const [query, setQuery] = useState('');
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState({});
  useEffect(()=>setExpanded({}),[pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const before = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = mobileRef.current;
    const focusables = () => [...(panel?.querySelectorAll('a[href],button:not([disabled]),input:not([disabled])') || [])];
    focusables()[0]?.focus();
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); onCloseMobile(); }
      if (e.key === 'Tab') {
        const items = focusables(); const first = items[0]; const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || !panel?.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !panel?.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = oldOverflow; if (before?.isConnected) before.focus(); };
  }, [mobileOpen, onCloseMobile]);
  const items = navItemsFor(portalKey, identity);
  const live = items.filter((i) => !i.planned);
  const groups = groupNavigation(live, query);
  const planned = items.filter((i) => i.planned);

  const content = (isMobile) => (
    <div className="relative flex h-full flex-col overflow-hidden bg-navy">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(120% 55% at 0% 0%, rgb(var(--brand-fill-rgb) / 0.35), transparent 62%), radial-gradient(90% 40% at 100% 100%, rgb(var(--glow-rgb) / 0.12), transparent 70%)' }} />
      <div className={cn('relative flex h-16 shrink-0 items-center border-b border-white/10 px-4', collapsed && !isMobile ? 'justify-center' : 'justify-between')}>
        <Link to={PORTALS[portalKey].base} onClick={isMobile ? onCloseMobile : undefined} aria-label="AXIOM HealthAI home"><Logo collapsed={collapsed && !isMobile} inverted /></Link>
        {isMobile && <button type="button" onClick={onCloseMobile} aria-label="Close menu" className="rounded-lg p-1.5 text-navy-300 hover:bg-white/10"><X className="h-5 w-5" /></button>}
      </div>
      {(!collapsed || isMobile) && <div className="relative px-3 pt-3"><label className="relative block"><span className="sr-only">Search navigation</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-300" aria-hidden/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a page" className="w-full rounded-xl border border-white/10 bg-white/[0.07] py-2.5 pl-9 pr-2 text-sm text-white placeholder:text-navy-300 focus:border-white/30 focus:outline-none"/></label></div>}
      <nav aria-label={`${PORTALS[portalKey].label} navigation`} className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {collapsed && !isMobile ? live.map(i=><Item key={i.href} item={i} collapsed onNavigate={onCloseMobile}/>) : groups.map(group => { const active=group.items.some(i=>i.end?pathname===i.href:pathname===i.href||pathname.startsWith(i.href+'/')); const open=!!query.trim() || (expanded[group.label] ?? (active||group.label==='Care')); return <div key={group.label} className="space-y-1 pb-2"><button type="button" aria-expanded={open} onClick={()=>setExpanded(v=>({...v,[group.label]:!open}))} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[11px] font-semibold tracking-wide text-navy-300/80 hover:bg-white/10"><span>{group.label}</span><ChevronDown size={15} className={cn('transition-transform',open&&'rotate-180')}/></button>{open&&group.items.map(i=><Item key={i.href} item={i} onNavigate={()=>{setQuery('');onCloseMobile();}}/>)}</div>;})}
        {(!collapsed || isMobile) && !groups.length && <p role="status" className="px-3 py-3 text-sm text-navy-300">No matching pages.</p>}
        {planned.length > 0 && (!query.trim() || (collapsed && !isMobile)) && (
          <>
            {!(collapsed && !isMobile) && <p className="px-3 pb-1 pt-6 text-xs font-semibold text-navy-300/70">Coming in later phases</p>}
            {planned.map((i) => <Item key={i.href} item={i} collapsed={collapsed && !isMobile} onNavigate={onCloseMobile} />)}
          </>
        )}
      </nav>
      <Link to="/emergency" onClick={onCloseMobile} aria-label="Public emergency assistance" className="relative mx-3 mb-3 flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-red-300/50 bg-red-500/15 px-2 py-2 text-sm font-semibold text-red-100"><HeartPulse className="h-5 w-5 shrink-0" aria-hidden/>{(!collapsed || isMobile) && 'Emergency help'}</Link>
      {!isMobile && (
        <button type="button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="relative flex h-12 shrink-0 items-center justify-center gap-2 border-t border-white/10 text-xs text-navy-300 transition-colors hover:bg-white/[0.06] hover:text-white">
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" />Collapse</>}
        </button>
      )}
    </div>
  );

  return (
    <>
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block', collapsed ? 'w-[72px]' : 'w-64', 'shadow-pop')}>{content(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/60 backdrop-blur-sm" onClick={onCloseMobile} aria-hidden />
          <aside ref={mobileRef} role="dialog" aria-modal="true" aria-label="Navigation menu" className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-pop">{content(true)}</aside>
        </div>
      )}
    </>
  );
}
