import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useResendVerification } from '@/api/auth';
import { DevTokenLink } from '@/components/DevTokenLink';
import { Button } from '@/components/ui/Button';
import { AuthHeading } from '@/layouts/AuthLayout';

const COOLDOWN = 60;

/** Shown after registering, or when signing in before verifying. */
export default function CheckEmail() {
  const { state } = useLocation();
  const email = state?.email;
  const [devData, setDevData] = useState(state?.dev ? { dev: state.dev } : null);
  const [wait, setWait] = useState(state?.unverified ? 0 : COOLDOWN);
  const resend = useResendVerification();

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!email) return <Navigate to="/login" replace />;

  const onResend = () =>
    resend.mutate(email, {
      onSuccess: (data) => {
        toast.success('A new link is on its way.');
        setDevData(data);
        setWait(COOLDOWN);
      },
    });

  return (
    <>
      <div className="grid size-16 place-items-center rounded-[20px] bg-lime text-[#0e0f0c]">
        <Mail className="size-7" />
      </div>
      <AuthHeading title={state?.unverified ? 'Verify your email first' : 'Check your inbox'}>
        We sent a link to <strong className="font-semibold text-text">{email}</strong>. Open it to verify your address, then sign in. It expires in 24 hours.
      </AuthHeading>
      <DevTokenLink data={devData} path="/verify-email">
        Verify my email
      </DevTokenLink>
      <Button size="lg" onClick={onResend} disabled={wait > 0} loading={resend.isPending}>
        {wait > 0 ? `Resend in 0:${String(wait).padStart(2, '0')}` : 'Resend the link'}
      </Button>
      <p className="text-center text-sm text-muted">
        Already verified?{' '}
        <Link to="/login" state={{ email }} className="font-medium text-text underline">
          Sign in
        </Link>
      </p>
      <p className="text-center text-sm text-muted">
        Wrong email?{' '}
        <Link to="/register" className="font-medium text-text underline">
          Go back
        </Link>
      </p>
    </>
  );
}
