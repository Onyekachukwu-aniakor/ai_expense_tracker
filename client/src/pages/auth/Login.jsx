import { Link, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { useLogin, useStartDemo } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthHeading, OrDivider } from '@/layouts/AuthLayout';
import { applyFieldErrors } from '@/lib/api';
import { afterSignInPath } from '@/routes/guards';
import { email } from '@/lib/validation';

const schema = z.object({ email, password: z.string().min(1, 'Enter your password') });

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  // Back to where they were going, or to an invite they opened before signing in.
  const from = afterSignInPath(location);
  const login = useLogin();
  const demo = useStartDemo();

  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: location.state?.email ?? '', password: '' } });

  const onSubmit = (values) =>
    login.mutate(values, {
      onSuccess: ({ user }) => {
        toast.success(`Welcome back, ${user.firstName}`);
        navigate(from, { replace: true });
      },
      onError: (err) => {
        if (err.code === 'EMAIL_NOT_VERIFIED') navigate('/check-email', { state: { email: getValues('email'), unverified: true } });
        else if (err.code === 'INVALID_CREDENTIALS') setError('password', { message: 'Incorrect email or password' });
        else applyFieldErrors(err, setError, ['email', 'password']);
      },
    });

  const startDemo = () =>
    demo.mutate(undefined, {
      onSuccess: () => {
        toast.success("You're in the demo. Changes are deleted after 24 hours.");
        navigate('/dashboard', { replace: true });
      },
    });

  return (
    <>
      <AuthHeading title="Welcome back">Sign in to your workspace.</AuthHeading>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Field label="Email" error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
        </Field>
        <Field
          label="Password"
          error={errors.password?.message}
          trailing={
            <Link to="/forgot-password" className="text-xs text-text2 underline">
              Forgot?
            </Link>
          }
        >
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...register('password')} />}
        </Field>
        <Button type="submit" size="lg" className="mt-1" loading={login.isPending}>
          Sign in
        </Button>
      </form>
      <OrDivider />
      <Button variant="lime" size="lg" onClick={startDemo} loading={demo.isPending}>
        Try the demo — no sign-up
      </Button>
      <p className="text-center text-sm text-muted">
        New here?{' '}
        <Link to="/register" className="font-medium text-text underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
