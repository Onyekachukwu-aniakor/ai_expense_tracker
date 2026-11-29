import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check } from 'lucide-react';
import { useForgotPassword } from '@/api/auth';
import { DevTokenLink } from '@/components/DevTokenLink';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthHeading } from '@/layouts/AuthLayout';
import { email } from '@/lib/validation';

const schema = z.object({ email });

export default function ForgotPassword() {
  const forgot = useForgotPassword();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  if (forgot.isSuccess) {
    return (
      <>
        <div className="grid size-16 place-items-center rounded-[20px] bg-ok-bg text-ok-fg">
          <Check className="size-7" strokeWidth={2.25} />
        </div>
        <AuthHeading title="Reset link sent">
          If an account exists for {getValues('email')}, a reset link is on its way. It works once and expires in 30 minutes.
        </AuthHeading>
        <DevTokenLink data={forgot.data} path="/reset-password">
          Choose a new password
        </DevTokenLink>
        <Button size="lg" to="/login">
          Back to sign in
        </Button>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Reset your password">Enter your email and we'll send you a link to choose a new one.</AuthHeading>
      <form onSubmit={handleSubmit(({ email: e }) => forgot.mutate(e))} className="flex flex-col gap-4" noValidate>
        <Field label="Email" error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
        </Field>
        <Button type="submit" size="lg" className="mt-1" loading={forgot.isPending}>
          Send reset link
        </Button>
      </form>
      <p className="text-center text-sm text-muted">
        Remembered it?{' '}
        <Link to="/login" className="font-medium text-text underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
