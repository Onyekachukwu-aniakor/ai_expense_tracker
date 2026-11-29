import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAcceptInvite, useInvitePreview, useLogout, useMe } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { AuthHeading } from '@/layouts/AuthLayout';

const ROLE = { admin: 'an Admin', finance: 'Finance', member: 'a Member', auditor: 'an Auditor' };
export const PENDING_INVITE_KEY = 'pendingInvite';

/** /invite/:token — preview the invite, then join (signing in or registering first if needed). */
export default function AcceptInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { data: me, isPending: meLoading } = useMe();
  const { data: invite, isPending, error } = useInvitePreview(token);
  const accept = useAcceptInvite();
  const logout = useLogout();

  // Remember a valid invite across sign-in / registration; forget a dead one.
  useEffect(() => {
    try {
      if (error) sessionStorage.removeItem(PENDING_INVITE_KEY);
      else if (token && invite) sessionStorage.setItem(PENDING_INVITE_KEY, token);
    } catch {
      /* storage blocked: the user can reopen the email link */
    }
  }, [token, invite, error]);

  if (isPending || meLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-muted" role="status">
        <Spinner /> Checking your invite…
      </div>
    );
  }

  if (error) {
    return (
      <>
        <div className="grid size-16 place-items-center rounded-[20px] bg-bad-bg text-bad-fg">
          <X className="size-7" strokeWidth={2.5} />
        </div>
        <AuthHeading title="This invite doesn't work">{error.message}. Ask whoever invited you to send a new one.</AuthHeading>
        <Button size="lg" to={me ? '/dashboard' : '/login'}>
          {me ? 'Go to dashboard' : 'Sign in'}
        </Button>
      </>
    );
  }

  const signedInAs = me?.user?.email;
  const rightAccount = signedInAs && signedInAs === invite.email;

  const join = () =>
    accept.mutate(token, {
      onSuccess: () => {
        try {
          sessionStorage.removeItem(PENDING_INVITE_KEY);
        } catch {
          /* ignore */
        }
        toast.success(`You've joined ${invite.workspaceName}`);
        navigate('/dashboard', { replace: true });
      },
    });

  return (
    <>
      <div className="grid size-16 place-items-center rounded-[20px] bg-lime text-[#0e0f0c]">
        <Users className="size-7" />
      </div>
      <AuthHeading title={`Join ${invite.workspaceName}`}>
        {invite.invitedBy ?? 'Someone'} invited <strong className="font-semibold text-text">{invite.email}</strong> to join as {ROLE[invite.role] ?? invite.role}.
      </AuthHeading>

      {rightAccount ? (
        <Button size="lg" variant="lime" onClick={join} loading={accept.isPending}>
          Join {invite.workspaceName}
        </Button>
      ) : signedInAs ? (
        <>
          <p className="m-0 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn-fg">
            You're signed in as {signedInAs}. Sign out and sign in as {invite.email} to accept.
          </p>
          <Button size="lg" loading={logout.isPending} onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login', { state: { email: invite.email } }) })}>
            Sign out and switch account
          </Button>
        </>
      ) : invite.hasAccount ? (
        <Button size="lg" to="/login" state={{ email: invite.email, from: { pathname: `/invite/${token}` } }}>
          Sign in to accept
        </Button>
      ) : (
        <>
          <Button size="lg" to={`/register?email=${encodeURIComponent(invite.email)}`}>
            Create an account to accept
          </Button>
          <p className="m-0 text-center text-xs text-muted2">After verifying your email and signing in, you'll come back here to join.</p>
        </>
      )}
    </>
  );
}
