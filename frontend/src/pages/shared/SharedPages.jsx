import { Link, useLocation, useParams } from 'react-router-dom';
import { Compass, Hourglass } from 'lucide-react';
import { Button, EmptyState } from '../../components/ui/index.js';
import { PORTALS } from '../../config/portals.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { portalHome } from '../../config/portals.js';

export function NotFoundPage() {
  const { identity } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-6">
      <div className="card w-full max-w-md"><EmptyState icon={Compass} title="Page not found" description="The page you are looking for does not exist or has moved."
        action={<Link to={identity ? portalHome(identity.portal) : '/login'}><Button>Go to {identity ? 'dashboard' : 'sign in'}</Button></Link>} /></div>
    </div>
  );
}

/** Honest placeholder for modules that are scheduled but not built. Only reachable when VITE_SHOW_PLANNED=true. */
export function PlannedModulePage({ portalKey }) {
  const { slug } = useParams();
  const item = PORTALS[portalKey].nav.find((n) => n.slug === slug);
  const { pathname } = useLocation();
  return (
    <div className="card mx-auto mt-6 max-w-lg" data-path={pathname}>
      <EmptyState icon={Hourglass} title={`${item?.label ?? 'This module'} is not built yet`}
        description={item ? `It is planned for Phase ${item.planned}. Nothing on this page is functional.` : 'This module is not available.'}
        action={<Link to={PORTALS[portalKey].base}><Button variant="secondary">Back to dashboard</Button></Link>} />
    </div>
  );
}
