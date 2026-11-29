import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Check, X } from 'lucide-react';
import { useMe, useVerifyEmail } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { AuthHeading } from '@/layouts/AuthLayout';

/** Opened from the verification email: /verify-email?token=… */
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const verify = useVerifyEmail();
  const { data: me } = useMe();
  const sent = useRef(false);

  // Tokens work once, so send it exactly once (StrictMode runs effects twice in development).
  useEffect(() => {
    if (token && !sent.current) {
      sent.current = true;
      verify.mutate(token);
    }
  }, [token, verify]);

  if (!token || verify.isError) {
    return (
      <>
        <div className="grid size-16 place-items-center rounded-[20px] bg-bad-bg text-bad-fg">
          <X className="size-7" strokeWidth={2.5} />
        </div>
        <AuthHeading title="This link doesn't work">
          {verify.error?.message ?? 'The link is missing its token.'} Links expire after 24 hours and work once. Sign in to get a new one.
        </AuthHeading>
        <Button size="lg" to="/login">
          Go to sign in
        </Button>
      </>
    );
  }

  if (!verify.isSuccess) {
    return (
      <div className="flex items-center gap-3 text-sm text-muted" role="status">
        <Spinner /> Verifying your email…
      </div>
    );
  }

  return (
    <>
      <div className="grid size-16 place-items-center rounded-[20px] bg-ok-bg text-ok-fg">
        <Check className="size-7" strokeWidth={2.5} />
      </div>
      <AuthHeading title="Email verified">Your account is ready. {me ? 'Head to your dashboard.' : 'Sign in to get started.'}</AuthHeading>
      <Button size="lg" to={me ? '/dashboard' : '/login'}>
        {me ? 'Go to dashboard' : 'Sign in'}
      </Button>
      {!me && (
        <p className="text-center text-sm text-muted">
          Want a look around first?{' '}
          <Link to="/login" className="font-medium text-text underline">
            Try the demo
          </Link>
        </p>
      )}
    </>
  );
}
