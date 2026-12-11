import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { PORTALS } from '../../config/portals.js';

const titleCase = (s) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function Breadcrumbs({ portalKey }) {
  const { pathname } = useLocation();
  const portal = PORTALS[portalKey];
  const isAccount = pathname.startsWith('/account');
  const rest = isAccount ? [] : pathname.slice(portal.base.length).split('/').filter(Boolean);
  const crumbs = [{ label: portal.label, to: portal.base }];
  if (isAccount) crumbs.push({ label: 'Account settings', to: null });
  let acc = portal.base;
  rest.forEach((seg, i) => {
    acc += `/${seg}`;
    const navMatch = portal.nav.find((n) => (n.to && n.to === `/${seg}`) || n.slug === seg);
    if (seg === 'planned') return;
    crumbs.push({ label: navMatch?.label ?? titleCase(seg), to: i === rest.length - 1 ? null : acc });
  });
  if (crumbs.length === 1 && !isAccount) crumbs.push({ label: portal.nav[0].label, to: null });

  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 sm:block">
      <ol className="flex items-center gap-1.5 text-sm text-ink-muted">
        {crumbs.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />}
            {c.to ? <Link to={c.to} className="truncate hover:text-brand">{c.label}</Link> : <span className="truncate font-medium text-ink" aria-current="page">{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
