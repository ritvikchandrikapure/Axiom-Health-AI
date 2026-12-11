import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { portalHome } from '../../config/portals.js';
import { Skeleton } from '../ui/States.jsx';
import { EmptyState } from '../ui/States.jsx';
import { Button } from '../ui/Button.jsx';
import { Link } from 'react-router-dom';

export function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page" role="status" aria-label="Loading">
      <div className="w-64 space-y-3"><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div>
    </div>
  );
}

/** Signed-in users only. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Login/registration pages: bounce signed-in users to their own portal. */
export function PublicOnly() {
  const { status, identity } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to={portalHome(identity.portal)} replace />;
  return <Outlet />;
}

/** A user may only enter the portal that matches their identity. */
export function RequirePortal({ portal }) {
  const { identity } = useAuth();
  if (identity.portal !== portal) return <Navigate to={portalHome(identity.portal)} replace />;
  return <Outlet />;
}

export function Forbidden() {
  const { identity } = useAuth();
  return (
    <div className="card mx-auto mt-10 max-w-lg">
      <EmptyState icon={ShieldAlert} title="You do not have access to this page"
        description="Your role does not include this area. If you think this is a mistake, ask your organization admin."
        action={<Link to={portalHome(identity?.portal)}><Button variant="secondary">Back to dashboard</Button></Link>} />
    </div>
  );
}

/** Renders the child route only when the permission is held; otherwise an explanatory page (the API enforces it regardless). */
export function RequirePermission({ permission }) {
  const { can } = useAuth();
  return can(permission) ? <Outlet /> : <Forbidden />;
}
