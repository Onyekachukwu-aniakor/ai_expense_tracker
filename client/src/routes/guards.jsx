import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from '@/api/auth';
import { ErrorState } from '@/components/ui/Card';
import { PageLoader } from '@/components/ui/Spinner';

/**
 * Where to go after signing in: the page they were sent away from, an invite
 * they opened before signing in, or the dashboard.
 */
export function afterSignInPath(location) {
  const from = location.state?.from?.pathname;
  if (from) return from;
  try {
    const invite = sessionStorage.getItem('pendingInvite');
    if (invite) return `/invite/${invite}`;
  } catch {
    /* storage blocked */
  }
  return '/dashboard';
}

/** Signed-in pages. Sends visitors to /login and brings them back afterwards. */
export function RequireAuth() {
  const { data: me, isPending, error, refetch } = useMe();
  const location = useLocation();
  if (isPending) return <PageLoader />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorState error={error} onRetry={refetch} />
      </div>
    );
  }
  if (!me) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

/** Login/register pages. Signed-in users go on to where they were heading. */
export function GuestOnly() {
  const { data: me, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <PageLoader />;
  if (me) return <Navigate to={afterSignInPath(location)} replace />;
  return <Outlet />;
}
