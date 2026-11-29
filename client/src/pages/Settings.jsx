import { Link, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { useChangePassword, useLogoutAll, useUpdateMe } from '@/api/auth';
import { useUpdateWorkspace, useWorkspaceDetails } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { penceToPounds, poundsToPence } from '@/lib/format';
import { newPassword } from '@/lib/validation';
import { SignOutButton } from '@/components/SignOutButton';
import { AvatarUploader, BrandingCard, DangerZone, InstallAppCard, NotificationsCard, OwnershipCard, timezones } from './settings/SettingsCards';

export default function Settings() {
  const { user, isDemo, managesSettings, workspace, isCompany } = useWorkspace();
  return (
    <>
      <PageHeader eyebrow={`${user?.firstName} ${user?.lastName} · ${user?.email ?? ''}`} title="Settings">
        <SignOutButton />
      </PageHeader>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] items-start gap-4">
        <ProfileCard />
        <Card className="flex flex-col gap-4">
          <CardTitle>Appearance</CardTitle>
          <ThemeSwitcher />
          <p className="text-[13px] text-muted">Dark is the default. Saved on this device.</p>
        </Card>
        <NotificationsCard />
        {managesSettings && <WorkspaceCard key={workspace?.id} />}
        {managesSettings && <BrandingCard key={`brand-${workspace?.id}`} />}
        {isCompany && <OwnershipCard key={`own-${workspace?.id}`} />}
        <InstallAppCard />
        {isDemo ? (
          <Card>
            <CardTitle>Security</CardTitle>
            <p className="mt-3 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn-fg">Email and password can't be changed in the demo.</p>
          </Card>
        ) : (
          <SecurityCard />
        )}
        <DangerZone key={`danger-${workspace?.id}`} />
      </div>
    </>
  );
}

const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(60),
  lastName: z.string().trim().min(1, 'Required').max(60),
  dateFormat: z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']),
  timezone: z.string().min(1),
});

function ProfileCard() {
  const { user } = useWorkspace();
  const update = useUpdateMe();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', dateFormat: user?.dateFormat ?? 'DD/MM/YYYY', timezone: user?.timezone ?? 'Europe/London' },
  });

  const onSubmit = (v) =>
    update.mutate(v, {
      onSuccess: () => {
        toast.success('Profile saved');
        reset(v);
      },
      onError: (err) => applyFieldErrors(err, setError),
    });

  return (
    <Card as="form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <CardTitle>Profile</CardTitle>
      <AvatarUploader />
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" error={errors.firstName?.message}>
          {(p) => <Input {...p} autoComplete="given-name" {...register('firstName')} />}
        </Field>
        <Field label="Last name" error={errors.lastName?.message}>
          {(p) => <Input {...p} autoComplete="family-name" {...register('lastName')} />}
        </Field>
      </div>
      <Field label="Email" hint="Changing your email isn't available yet.">
        {(p) => <Input {...p} value={user?.email ?? ''} readOnly disabled />}
      </Field>
      <Field label="Date format">
        {(p) => (
          <Select {...p} {...register('dateFormat')}>
            <option value="DD/MM/YYYY">DD/MM/YYYY</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            <option value="YYYY-MM-DD">YYYY-MM-DD</option>
          </Select>
        )}
      </Field>
      <Field label="Your timezone" hint="Used for your own dates. Budgets follow the workspace timezone.">
        {(p) => (
          <Select {...p} {...register('timezone')}>
            {timezones().map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" className="self-start" disabled={!isDirty} loading={update.isPending}>
        Save profile
      </Button>
    </Card>
  );
}

const money = (msg) => z.string().refine((v) => v.trim() === '' || poundsToPence(v) >= 0, msg);
const workspaceSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  weekStartDay: z.coerce.number().int().min(1).max(7),
  monthStartDay: z.coerce.number().int().min(1).max(28),
  autoApproveLimit: money('Enter an amount, or leave empty to switch it off'),
  receiptRequiredAbove: money('Enter an amount'),
  reminderDays: z.coerce.number().int().min(1).max(30),
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function WorkspaceCard() {
  const { data } = useWorkspaceDetails();
  const ws = data?.workspace;
  if (!ws) return <Card className="h-64 animate-pulse" />;
  return <WorkspaceForm ws={ws} />;
}

function WorkspaceForm({ ws }) {
  const update = useUpdateWorkspace();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(workspaceSchema),
    defaultValues: {
      name: ws.name,
      weekStartDay: ws.weekStartDay ?? 1,
      monthStartDay: ws.monthStartDay ?? 1,
      autoApproveLimit: ws.approvalSettings?.autoApproveLimit != null ? penceToPounds(ws.approvalSettings.autoApproveLimit) : '',
      receiptRequiredAbove: penceToPounds(ws.approvalSettings?.receiptRequiredAbove ?? 2500),
      reminderDays: ws.approvalSettings?.reminderDays ?? 3,
    },
  });
  const company = ws.type === 'company';

  const onSubmit = (values) => {
    const { autoApproveLimit, receiptRequiredAbove, reminderDays, ...v } = values;
    const body = {
      ...v,
      ...(company && {
        approvalSettings: {
          autoApproveLimit: autoApproveLimit.trim() === '' ? null : poundsToPence(autoApproveLimit),
          receiptRequiredAbove: poundsToPence(receiptRequiredAbove || '0'),
          reminderDays,
        },
      }),
    };
    update.mutate(body, {
      onSuccess: () => {
        toast.success('Workspace settings saved');
        reset(values);
      },
      onError: (err) => applyFieldErrors(err, setError),
    });
  };

  return (
    <Card as="form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <CardTitle>Workspace</CardTitle>
      <Field label="Name" error={errors.name?.message}>
        {(p) => <Input {...p} {...register('name')} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Week starts on">
          {(p) => (
            <Select {...p} {...register('weekStartDay')}>
              {DAYS.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Month starts on day" error={errors.monthStartDay?.message} hint="e.g. 25 for a salary cycle">
          {(p) => <Input {...p} type="number" min={1} max={28} {...register('monthStartDay')} />}
        </Field>
      </div>
      {company && (
        <fieldset className="m-0 flex flex-col gap-3 rounded-2xl border border-line p-4">
          <legend className="px-1 text-[13px] font-semibold">Approvals</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Skip line manager at or below (£)" error={errors.autoApproveLimit?.message} hint="Empty = off. Still goes to Finance.">
              {(p) => <Input {...p} inputMode="decimal" placeholder="Off" {...register('autoApproveLimit')} />}
            </Field>
            <Field label="Receipt needed above (£)" error={errors.receiptRequiredAbove?.message}>
              {(p) => <Input {...p} inputMode="decimal" {...register('receiptRequiredAbove')} />}
            </Field>
          </div>
          <Field label="Remind approvers after (working days)" error={errors.reminderDays?.message}>
            {(p) => <Input {...p} type="number" min={1} max={30} {...register('reminderDays')} />}
          </Field>
          <p className="m-0 text-xs text-muted2">
            Members, line managers and cost centres are on the{' '}
            <Link to="/settings/members" className="text-text underline">
              Team
            </Link>{' '}
            page.
          </p>
        </fieldset>
      )}
      <p className="text-[13px] text-muted">Currency is GBP (£). Times use {ws.timezone ?? 'Europe/London'}.</p>
      <Button type="submit" className="self-start" disabled={!isDirty} loading={update.isPending}>
        Save workspace
      </Button>
    </Card>
  );
}

const passwordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword, confirm: z.string() })
  .refine((d) => d.newPassword === d.confirm, { path: ['confirm'], message: "Passwords don't match" });

function SecurityCard() {
  const change = useChangePassword();
  const logoutAll = useLogoutAll();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });

  const onSubmit = ({ currentPassword, newPassword: np }) =>
    change.mutate(
      { currentPassword, newPassword: np },
      {
        onSuccess: (data) => {
          toast.success(data.message);
          reset();
        },
        onError: (err) => {
          if (err.status === 401 || err.code === 'WRONG_PASSWORD') setError('currentPassword', { message: err.message });
          else applyFieldErrors(err, setError, ['currentPassword', 'newPassword']);
        },
      },
    );

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle>Security</CardTitle>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Field label="Current password" error={errors.currentPassword?.message}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...register('currentPassword')} />}
        </Field>
        <Field label="New password" error={errors.newPassword?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('newPassword')} />}
        </Field>
        <Field label="Confirm new password" error={errors.confirm?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register('confirm')} />}
        </Field>
        <Button type="submit" className="self-start" loading={change.isPending}>
          Change password
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[13px] text-muted">Signed in somewhere you don't recognise?</p>
        <Button
          variant="outline"
          loading={logoutAll.isPending}
          onClick={() =>
            logoutAll.mutate(undefined, {
              onSuccess: () => {
                toast.success('Signed out of all devices');
                navigate('/login', { replace: true });
              },
            })
          }
        >
          Sign out everywhere
        </Button>
      </div>
    </Card>
  );
}
