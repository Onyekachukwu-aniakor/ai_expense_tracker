import { useNavigate, useSearchParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import { resetSession, useResetPassword } from '@/api/auth';
import { PasswordStrength } from '@/components/PasswordStrength';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthHeading } from '@/layouts/AuthLayout';
import { applyFieldErrors } from '@/lib/api';
import { newPassword } from '@/lib/validation';

const schema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ['confirm'], message: "Passwords don't match" });

/** Opened from the reset email: /reset-password?token=… */
export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reset = useResetPassword();
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } });
  const password = useWatch({ control, name: 'password' });

  const onSubmit = ({ password: p }) =>
    reset.mutate(
      { token, password: p },
      {
        onSuccess: (data) => {
          // The API signs out every device after a reset.
          resetSession(qc, null);
          toast.success(data.message);
          navigate('/login', { replace: true });
        },
        onError: (err) => applyFieldErrors(err, setError, ['password']),
      },
    );

  if (!token) {
    return (
      <>
        <AuthHeading title="This link doesn't work">The reset link is missing its token. Ask for a new one.</AuthHeading>
        <Button size="lg" to="/forgot-password">
          Send a new link
        </Button>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Choose a new password">You'll be signed out on every device and can sign in again straight away.</AuthHeading>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Field label="New password" error={errors.password?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}
        </Field>
        <PasswordStrength password={password} />
        <Field label="Confirm new password" error={errors.confirm?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('confirm')} />}
        </Field>
        <Button type="submit" size="lg" className="mt-1" loading={reset.isPending}>
          Update password
        </Button>
        {reset.error?.code === 'INVALID_TOKEN' && (
          <Button variant="outline" size="lg" to="/forgot-password">
            Send a new link
          </Button>
        )}
      </form>
    </>
  );
}
