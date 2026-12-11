import { NavLink } from 'react-router-dom';
import { HeartPulse, Menu } from 'lucide-react';
import { navItemsFor } from './Sidebar.jsx';
import { cn } from '../../lib/cn.js';
export function MobilePatientNav({ identity, onOpenMenu, mobileOpen }) {
  const permitted = navItemsFor('patient', identity).filter(item => !item.planned);
  const shortcuts = ['/patient','/patient/hospitals','/patient/appointments'].map(path => permitted.find(item => item.href === path)).filter(Boolean);
  return <nav aria-label="Patient quick navigation" className="patient-mobile-nav no-print fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-line bg-surface px-1 shadow-pop lg:hidden">
    {shortcuts.map(item => {const Icon = item.icon;return <NavLink key={item.href} to={item.href} end={!!item.end} className={({isActive})=>cn('flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium', isActive?'bg-brand-50 text-brand':'text-ink-soft')}><Icon className="h-5 w-5 shrink-0" aria-hidden/><span>{item.href.endsWith('/hospitals')?'Find care':item.label}</span></NavLink>;})}
    <NavLink to="/patient/emergency" className="flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold text-danger"><HeartPulse className="h-5 w-5" aria-hidden/>SOS</NavLink>
    <button type="button" onClick={onOpenMenu} aria-expanded={!!mobileOpen} className="flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium text-ink-soft"><Menu className="h-5 w-5" aria-hidden/>More</button>
  </nav>;
}
