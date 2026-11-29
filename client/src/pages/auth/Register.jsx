import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRegister } from '@/api/auth';
import { PasswordStrength, strengthLabel } from '@/components/PasswordStrength';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthHeading } from '@/layouts/AuthLayout';
import { applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/cn';
import { email, newPassword } from '@/lib/validation';

const name = z.string().trim().min(1, 'Required').max(60, 'Too long');
const schema = z
  .object({
    firstName: name,
    lastName: name,
    email,
    password: newPassword,
    accountType: z.enum(['individual', 'company']),
    companyName: z.string().trim().max(100),
  })
  .refine((d) => d.accountType !== 'company' || d.companyName.length > 0, { path: ['companyName'], message: 'Enter your company name' });

const TYPES = [
  { value: 'individual', title: 'Personal', sub: 'Just my money' },
  { value: 'company', title: 'Company', sub: 'Team expenses' },
];

export default function Register() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const registerUser = useRegister();
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: params.get('email') ?? '', password: '', accountType: 'individual', companyName: '' },
  });
  const [password, accountType] = useWatch({ control, name: ['password', 'accountType'] });
  const strength = strengthLabel(password);

  const onSubmit = ({ companyName, ...values }) =>
    registerUser.mutate(
      { ...values, ...(values.accountType === 'company' && { companyName }) },
      {
        onSuccess: (data) => navigate('/check-email', { state: { email: values.email, dev: data.dev } }),
        onError: (err) => {
          if (err.code === 'EMAIL_TAKEN') setError('email', { message: 'An account with this email already exists' });
          else applyFieldErrors(err, setError);
        },
      },
    );

  return (
    <>
      <AuthHeading title="Create your account">Free for personal use. Set up a company workspace any time.</AuthHeading>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" error={errors.firstName?.message}>
            {(p) => <Input {...p} autoComplete="given-name" {...register('firstName')} />}
          </Field>
          <Field label="Last name" error={errors.lastName?.message}>
            {(p) => <Input {...p} autoComplete="family-name" {...register('lastName')} />}
          </Field>
        </div>
        <Field label="Email" error={errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}
        </Field>
        <Field
          label="Password"
          error={errors.password?.message}
          hint="At least 8 characters. Avoid common passwords."
          trailing={strength && <span className={cn('text-[11px] font-semibold', strength.good ? 'text-[#4d7a12]' : 'text-bad-fg')}>{strength.text}</span>}
        >
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}
        </Field>
        <PasswordStrength password={password} />

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-text2">I'm setting up</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {TYPES.map((t) => {
              const on = accountType === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setValue('accountType', t.value, { shouldValidate: false })}
                  className={cn('rounded-[14px] bg-card px-3.5 py-3 text-left', on ? 'border-2 border-text' : 'border border-line hover:bg-soft')}
                >
                  <div className="text-sm font-semibold">{t.title}</div>
                  <div className="mt-0.5 text-xs text-muted2">{t.sub}</div>
                </button>
              );
            })}
          </div>
        </fieldset>
        {accountType === 'company' && (
          <Field label="Company name" error={errors.companyName?.message}>
            {(p) => <Input {...p} autoComplete="organization" {...register('companyName')} />}
          </Field>
        )}

        <Button type="submit" size="lg" className="mt-1" loading={registerUser.isPending}>
          Create account
        </Button>
      </form>
      <p className="text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-text underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
