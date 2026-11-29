import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Camera, Check, Download } from 'lucide-react';
import { useDeleteMe, useUpdateMe } from '@/api/auth';
import {
  useAcceptOwnershipTransfer,
  useCancelOwnershipTransfer,
  useDeleteWorkspace,
  useMembers,
  useRequestOwnershipTransfer,
  useUpdateWorkspace,
  useWorkspaceDetails,
} from '@/api/workspace';
import { UserAvatar, WorkspaceBadge } from '@/components/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { ACCENTS, useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { penceToPounds, poundsToPence } from '@/lib/format';
import { uploadFile } from '@/lib/uploads';

// ── Profile photo ────────────────────────────────────────────────────────────
export function AvatarUploader() {
  const { user } = useWorkspace();
  const update = useUpdateMe();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { upload } = await uploadFile(file, { kind: 'avatar' });
      await update.mutateAsync({ avatarUploadId: upload.id });
      toast.success('Profile photo updated');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      input.current.value = '';
    }
  };

  return (
    <div className="flex items-center gap-4">
      <UserAvatar user={user} className="size-16 text-lg" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => input.current?.click()} loading={busy}>
          <Camera className="size-4" />
          {user?.avatarUploadId ? 'Change photo' : 'Add a photo'}
        </Button>
        {user?.avatarUploadId && (
          <Button size="sm" variant="ghost" onClick={() => update.mutate({ avatarUploadId: null }, { onSuccess: () => toast.success('Photo removed') })}>
            Remove
          </Button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="Profile photo" onChange={(e) => pick(e.target.files[0])} />
    </div>
  );
}

/** Every IANA timezone the browser knows, with Europe/London first. */
export function timezones() {
  const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['Europe/London', 'UTC'];
  return ['Europe/London', ...all.filter((z) => z !== 'Europe/London')];
}

// ── Notification preferences (scope §10) ─────────────────────────────────────
const PREFS = [
  ['budget_alerts', 'Budget reaches 80% / 100%'],
  ['income_alerts', 'Spending reaches 90% / 100% of income'],
  ['approval_requests', 'An expense is waiting for my approval'],
  ['approval_outcomes', 'My expense is approved, returned or rejected'],
  ['approval_reminders', 'Approval reminders (3 working days)'],
  ['reimbursed', 'My expense is marked reimbursed'],
  ['upcoming_bills', 'A recurring bill is due in 3 days'],
  ['recurring_posted', 'A recurring transaction was posted', ['inApp']],
  ['large_expense', 'A single expense is above my amount'],
  ['weekly_summary', 'Weekly spending summary (Mondays)', ['email']],
  ['member_joined', 'Someone joins the company'],
];
const DEFAULTS = {
  budget_alerts: { inApp: true, email: true },
  income_alerts: { inApp: true, email: true },
  approval_requests: { inApp: true, email: true },
  approval_outcomes: { inApp: true, email: true },
  approval_reminders: { inApp: true, email: true },
  reimbursed: { inApp: true, email: true },
  upcoming_bills: { inApp: true, email: true },
  recurring_posted: { inApp: true, email: false },
  large_expense: { inApp: false, email: false, threshold: 50000 },
  weekly_summary: { email: true },
  member_joined: { inApp: true, email: false },
};

function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-10 shrink-0 rounded-full transition disabled:opacity-30', checked ? 'bg-lime' : 'bg-track')}
    >
      <span className={cn('absolute top-0.5 size-5 rounded-full shadow transition-all', checked ? 'left-[18px] bg-[#0e0f0c]' : 'left-0.5 bg-muted2')} />
    </button>
  );
}

export function NotificationsCard() {
  const { user, isDemo } = useWorkspace();
  const update = useUpdateMe();
  const saved = user?.notificationPrefs ?? {};
  const prefs = Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, { ...d, ...(saved[k] ?? {}) }]));
  const [threshold, setThreshold] = useState(penceToPounds(prefs.large_expense.threshold));

  const set = (key, patch, msg = 'Saved') => update.mutate({ notificationPrefs: { [key]: patch } }, { onSuccess: () => toast.success(msg) });

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Notifications</CardTitle>
      <p className="m-0 text-[13px] text-muted">
        Choose how you hear about each thing. Sign-in, password and invite emails are always sent.
        {isDemo && ' Demo accounts never receive email.'}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-3 text-sm">
        <span />
        <span className="text-xs text-muted2">In-app</span>
        <span className="text-xs text-muted2">Email</span>
        {PREFS.map(([key, label, only]) => {
          const p = prefs[key];
          const can = (ch) => !only || only.includes(ch);
          return (
            <div key={key} className="contents">
              <span className="min-w-0">{label}</span>
              <Toggle label={`${label}: in-app`} checked={can('inApp') && !!p.inApp} disabled={!can('inApp') || update.isPending} onChange={(v) => set(key, { inApp: v })} />
              <Toggle label={`${label}: email`} checked={can('email') && !!p.email} disabled={!can('email') || update.isPending} onChange={(v) => set(key, { email: v })} />
            </div>
          );
        })}
      </div>
      <form
        className="flex items-end gap-2 border-t border-line pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const pence = poundsToPence(threshold);
          if (!(pence >= 100)) return toast.error('Enter an amount of at least £1');
          set('large_expense', { threshold: pence }, 'Large-expense amount saved');
        }}
      >
        <Field label="Large expense means at least (£)" className="flex-1">
          {(p) => <Input {...p} inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />}
        </Field>
        <Button type="submit" variant="outline">
          Save
        </Button>
      </form>
    </Card>
  );
}

// ── Workspace logo & accent colour ───────────────────────────────────────────
export function BrandingCard() {
  const { workspace, workspaceId, isCompany } = useWorkspace();
  const update = useUpdateWorkspace();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const current = workspace?.accentColor ?? 'lime';

  const pickLogo = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { upload } = await uploadFile(file, { kind: 'logo', workspaceId });
      await update.mutateAsync({ logoUploadId: upload.id });
      toast.success('Logo updated');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      input.current.value = '';
    }
  };

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle>Look of this workspace</CardTitle>
      {isCompany && (
        <div className="flex items-center gap-4">
          <WorkspaceBadge workspace={workspace} className="size-14 text-base" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => input.current?.click()} loading={busy}>
              {workspace?.logoUploadId ? 'Change logo' : 'Upload company logo'}
            </Button>
            {workspace?.logoUploadId && (
              <Button size="sm" variant="ghost" onClick={() => update.mutate({ logoUploadId: null }, { onSuccess: () => toast.success('Logo removed') })}>
                Remove
              </Button>
            )}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Company logo" onChange={(e) => pickLogo(e.target.files[0])} />
        </div>
      )}
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 text-[13px] font-medium text-text2">Accent colour</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Accent colour">
          {Object.entries(ACCENTS).map(([id, a]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={current === id}
              aria-label={a.label}
              title={a.label}
              onClick={() => update.mutate({ accentColor: id }, { onSuccess: () => toast.success(`Accent: ${a.label}`) })}
              className={cn('grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-card', current === id && 'ring-2 ring-text')}
              style={{ background: a.hex }}
            >
              {current === id && <Check className="size-4 text-[#0e0f0c]" strokeWidth={3} />}
            </button>
          ))}
        </div>
        <p className="mt-2 mb-0 text-xs text-muted2">Applies to everyone in this workspace.</p>
      </fieldset>
    </Card>
  );
}

// ── Ownership transfer (scope §4) ────────────────────────────────────────────
export function OwnershipCard() {
  const { user, role, workspace, isDemo } = useWorkspace();
  const { data: details } = useWorkspaceDetails();
  const ws = details?.workspace;
  const isOwner = role === 'owner';
  const pendingId = ws?.pendingOwnerId ?? workspace?.pendingOwnerId;
  const forMe = pendingId && pendingId === user?.id;
  const members = useMembers({ enabled: isOwner });
  const [target, setTarget] = useState('');
  const request = useRequestOwnershipTransfer();
  const accept = useAcceptOwnershipTransfer();
  const cancel = useCancelOwnershipTransfer();

  if (!isOwner && !forMe) return null;
  const pendingName = members.data?.members.find((m) => m.userId === pendingId);

  if (forMe) {
    return (
      <Card className="flex flex-col gap-3 border-2 border-lime">
        <CardTitle>Become the Owner?</CardTitle>
        <p className="m-0 text-sm text-muted">You've been asked to take over {workspace?.name}. You'll manage everything, including deleting it; the current Owner becomes an Admin.</p>
        <div className="flex gap-2">
          <Button variant="outline" loading={cancel.isPending} onClick={() => cancel.mutate(undefined, { onSuccess: () => toast.success('Declined') })}>
            Decline
          </Button>
          <Button variant="lime" className="flex-1" loading={accept.isPending} onClick={() => accept.mutate(undefined, { onSuccess: () => toast.success(`You're now the Owner of ${workspace?.name}`) })}>
            Accept ownership
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Transfer ownership</CardTitle>
      {pendingId ? (
        <>
          <p className="m-0 text-sm text-muted">
            Waiting for {pendingName ? `${pendingName.firstName} ${pendingName.lastName}` : 'the new Owner'} to accept. You'll become an Admin when they do.
          </p>
          <Button variant="outline" className="self-start" loading={cancel.isPending} onClick={() => cancel.mutate(undefined, { onSuccess: () => toast.success('Transfer cancelled') })}>
            Cancel the transfer
          </Button>
        </>
      ) : (
        <>
          <p className="m-0 text-sm text-muted">Hand the company to another member (needed before you can delete your account). They must accept.</p>
          <div className="flex gap-2">
            <Select aria-label="New owner" value={target} onChange={(e) => setTarget(e.target.value)} disabled={isDemo}>
              <option value="">Choose a member…</option>
              {(members.data?.members ?? [])
                .filter((m) => !m.isYou)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.firstName} {m.lastName}
                  </option>
                ))}
            </Select>
            <Button disabled={!target || isDemo} loading={request.isPending} onClick={() => request.mutate(target, { onSuccess: () => toast.success('Request sent') })}>
              Send
            </Button>
          </div>
          {isDemo && <p className="m-0 text-xs text-muted2">Not available in the demo.</p>}
        </>
      )}
    </Card>
  );
}

// ── Install as an app (PWA) ──────────────────────────────────────────────────
export function InstallAppCard() {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches);
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle>Install the app</CardTitle>
      {installed ? (
        <p className="m-0 text-sm text-muted">Installed. Open it from your home screen or app list.</p>
      ) : prompt ? (
        <Button
          variant="lime"
          className="self-start"
          onClick={async () => {
            prompt.prompt();
            await prompt.userChoice;
            setPrompt(null);
          }}
        >
          <Download className="size-4" />
          Install Expense_Tracker
        </Button>
      ) : (
        <p className="m-0 text-sm text-muted">
          On iPhone: Share → <strong>Add to Home Screen</strong>. On Android or desktop Chrome/Edge: the install icon in the address bar, or the browser menu → <strong>Install app</strong>.
        </p>
      )}
    </Card>
  );
}

// ── Danger zone: delete workspace / delete account ───────────────────────────
export function DangerZone() {
  const { role, workspace, workspaces, isDemo } = useWorkspace();
  const navigate = useNavigate();
  const deleteWs = useDeleteWorkspace();
  const deleteMe = useDeleteMe();
  const [confirmName, setConfirmName] = useState('');
  const [password, setPassword] = useState('');
  const [meError, setMeError] = useState('');

  if (isDemo) return null;
  const canDeleteWs = role === 'owner' && workspaces.length > 1;

  return (
    <Card className="flex flex-col gap-5 border border-bad-fg/30">
      <CardTitle>Danger zone</CardTitle>
      {role === 'owner' && (
        <section className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-semibold tracking-normal">Delete “{workspace?.name}”</h3>
          {canDeleteWs ? (
            <>
              <p className="m-0 text-[13px] text-muted">Permanently deletes its transactions, budgets, receipts and members. Type the name to confirm.</p>
              <div className="flex gap-2">
                <Input aria-label="Workspace name to confirm" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={workspace?.name} />
                <Button
                  variant="danger"
                  disabled={confirmName !== workspace?.name}
                  loading={deleteWs.isPending}
                  onClick={() =>
                    deleteWs.mutate(undefined, {
                      onSuccess: () => {
                        toast.success(`${workspace?.name} deleted`);
                        navigate('/dashboard', { replace: true });
                      },
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            </>
          ) : (
            <p className="m-0 text-[13px] text-muted">This is your only workspace, so it can't be deleted. Delete your account instead.</p>
          )}
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-sm font-semibold tracking-normal">Delete my account</h3>
        <p className="m-0 text-[13px] text-muted">Deletes your login and your personal workspaces. If you own a company, transfer ownership (or delete it) first.</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMeError('');
            deleteMe.mutate(password, {
              onSuccess: () => {
                toast.success('Your account has been deleted');
                navigate('/', { replace: true });
              },
              onError: (err) => setMeError(err.code === 'OWNER_MUST_TRANSFER' ? `${err.message}: ${(err.details ?? []).map((d) => d.name).join(', ')}` : err.message),
            });
          }}
        >
          <Input type="password" aria-label="Your password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="danger" disabled={!password} loading={deleteMe.isPending}>
            Delete account
          </Button>
        </form>
        {meError && (
          <p className="m-0 text-xs text-bad-fg" role="alert">
            {meError}
          </p>
        )}
      </section>
    </Card>
  );
}
