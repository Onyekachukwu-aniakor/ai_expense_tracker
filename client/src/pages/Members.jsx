import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Copy, Plus, UserPlus } from 'lucide-react';
import { useCostCentres, useCreateCostCentre, useCreateInvite, useMembers, useRemoveMember, useRevokeInvite, useUpdateCostCentre, useUpdateMember } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { formatDate, initials } from '@/lib/format';
import { email } from '@/lib/validation';
import { AuditLogTab } from './settings/AuditLog';

export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', finance: 'Finance', member: 'Member', auditor: 'Auditor' };
const ROLE_TONE = { owner: 'ok', admin: 'info', finance: 'warn', member: 'neutral', auditor: 'info' };
const ROLE_HELP = {
  admin: 'Manages members, categories, cost centres and settings',
  finance: 'Final approval, budgets, accounts, income, reimbursements',
  member: 'Submits expenses; approves direct reports as their line manager',
  auditor: 'Read-only access to everything',
};
const SEES_ALL = ['owner', 'admin', 'finance', 'auditor'];

/** Members & cost centres (scope §4). Admin/Owner edit; Finance and Auditors can view. */
export default function Members() {
  const { workspace, isCompany, role, managesSettings } = useWorkspace();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = pathname.endsWith('cost-centres') ? 'cost-centres' : pathname.endsWith('audit-log') ? 'audit-log' : 'members';
  const seesAudit = ['owner', 'admin', 'auditor'].includes(role);

  if (!isCompany || !SEES_ALL.includes(role) || (tab === 'audit-log' && !seesAudit)) return <Navigate to="/403" replace />;

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Team">
        <Segmented
          label="Section"
          options={[
            { value: 'members', label: 'Members' },
            { value: 'cost-centres', label: 'Cost centres' },
            ...(seesAudit ? [{ value: 'audit-log', label: 'Audit log' }] : []),
          ]}
          value={tab}
          onChange={(v) => navigate(`/settings/${v}`)}
        />
      </PageHeader>
      {tab === 'members' ? <MembersTab canEdit={managesSettings} /> : tab === 'audit-log' ? <AuditLogTab /> : <CostCentresTab canEdit={managesSettings} />}
    </>
  );
}

function MembersTab({ canEdit }) {
  const { isDemo } = useWorkspace();
  const { data, isPending, error, refetch } = useMembers();
  const costCentres = useCostCentres();
  const update = useUpdateMember();
  const remove = useRemoveMember();
  const revoke = useRevokeInvite();
  const [inviting, setInviting] = useState(false);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isPending) return <Skeleton className="h-80 rounded-3xl" />;
  const members = data.members;
  const ccs = (costCentres.data ?? []).filter((c) => !c.archived);
  const change = (m, body, msg) => update.mutate({ id: m.id, ...body }, { onSuccess: () => toast.success(msg) });

  return (
    <>
      <Card className="overflow-x-auto px-5">
        <CardTitle
          className="px-1 pb-2"
          action={
            canEdit &&
            !isDemo && (
              <Button size="sm" onClick={() => setInviting(true)}>
                <UserPlus className="size-4 text-lime" />
                Invite people
              </Button>
            )
          }
        >
          {members.length} {members.length === 1 ? 'member' : 'members'}
        </CardTitle>
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-[11px] tracking-[0.08em] text-muted2 uppercase">
              <th className="px-1 py-2 font-medium">Person</th>
              <th className="py-2 font-medium">Role</th>
              <th className="py-2 font-medium">Line manager</th>
              <th className="py-2 font-medium">Cost centre</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const editable = canEdit && m.role !== 'owner';
              return (
                <tr key={m.id} className="border-t border-line align-middle">
                  <td className="px-1 py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-seg text-xs font-semibold">{initials(m.firstName, m.lastName)}</span>
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {m.firstName} {m.lastName} {m.isYou && <span className="font-normal text-muted2">(you)</span>}
                        </div>
                        <div className="truncate text-xs text-muted2">
                          {m.email}
                          {m.directReports > 0 && ` · manages ${m.directReports}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-2">
                    {editable && !m.isYou ? (
                      <Select aria-label={`Role for ${m.firstName}`} value={m.role} onChange={(e) => change(m, { role: e.target.value }, `${m.firstName} is now ${ROLE_LABEL[e.target.value]}`)} className="h-9 w-32 rounded-full">
                        {['admin', 'finance', 'member', 'auditor'].map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Tag tone={ROLE_TONE[m.role]}>{ROLE_LABEL[m.role]}</Tag>
                    )}
                  </td>
                  <td className="py-3 pr-2">
                    {canEdit ? (
                      <Select
                        aria-label={`Line manager for ${m.firstName}`}
                        value={m.lineManagerId ?? ''}
                        onChange={(e) => change(m, { lineManagerId: e.target.value || null }, 'Line manager updated')}
                        className="h-9 w-44 rounded-full"
                      >
                        <option value="">None — goes to Finance</option>
                        {members
                          .filter((x) => x.userId !== m.userId)
                          .map((x) => (
                            <option key={x.userId} value={x.userId}>
                              {x.firstName} {x.lastName}
                            </option>
                          ))}
                      </Select>
                    ) : (
                      <span className="text-text2">{m.lineManagerName ?? 'None'}</span>
                    )}
                  </td>
                  <td className="py-3 pr-2">
                    {canEdit ? (
                      <Select
                        aria-label={`Cost centre for ${m.firstName}`}
                        value={m.defaultCostCentreId ?? ''}
                        onChange={(e) => change(m, { defaultCostCentreId: e.target.value || null }, 'Cost centre updated')}
                        className="h-9 w-40 rounded-full"
                      >
                        <option value="">None</option>
                        {ccs.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className="text-text2">{ccs.find((c) => c.id === m.defaultCostCentreId)?.name ?? '—'}</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {editable && !m.isYou && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-bad-fg"
                        loading={remove.isPending && remove.variables === m.id}
                        onClick={() => {
                          if (window.confirm(`Remove ${m.firstName} ${m.lastName}? Their pending approvals move to their own line manager, or to Finance.`)) {
                            remove.mutate(m.id, { onSuccess: () => toast.success(`${m.firstName} removed`) });
                          }
                        }}
                      >
                        Remove
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {data.invites.length > 0 && (
        <Card className="px-5">
          <CardTitle className="px-1 pb-2">Pending invites</CardTitle>
          <ul className="m-0 list-none p-0">
            {data.invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 border-t border-line px-1 py-3 text-sm">
                <span className="grid size-9 place-items-center rounded-full bg-soft text-xs">@</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-xs text-muted2">
                    {ROLE_LABEL[i.role]} · expires {formatDate(i.expiresAt)}
                  </div>
                </div>
                <Tag tone="warn">Invited</Tag>
                {canEdit && (
                  <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id, { onSuccess: () => toast.success('Invite cancelled') })}>
                    Cancel
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Drawer open={inviting} onClose={() => setInviting(false)} title="Invite someone">
        {inviting && <InviteForm members={members} costCentres={ccs} onClose={() => setInviting(false)} />}
      </Drawer>
    </>
  );
}

const inviteSchema = z.object({
  email,
  role: z.enum(['admin', 'finance', 'member', 'auditor']),
  lineManagerId: z.string(),
  defaultCostCentreId: z.string(),
});

function InviteForm({ members, costCentres, onClose }) {
  const create = useCreateInvite();
  const [devLink, setDevLink] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', role: 'member', lineManagerId: '', defaultCostCentreId: '' } });
  const role = watch('role');

  const onSubmit = async (v) => {
    try {
      const data = await create.mutateAsync({
        email: v.email,
        role: v.role,
        ...(v.lineManagerId && { lineManagerId: v.lineManagerId }),
        ...(v.defaultCostCentreId && { defaultCostCentreId: v.defaultCostCentreId }),
      });
      toast.success(`Invite sent to ${v.email}`);
      if (import.meta.env.DEV && data.dev?.token) setDevLink(`${window.location.origin}/invite/${data.dev.token}`);
      else onClose();
      reset({ ...v, email: '' });
    } catch (err) {
      if (err.code === 'ALREADY_MEMBER') setError('email', { message: 'Already a member' });
      else applyFieldErrors(err, setError);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4" noValidate>
      <p className="m-0 text-sm text-muted">They'll get an email with a link that works for 7 days. They sign in (or create an account) with this email to join.</p>
      <Field label="Email" error={errors.email?.message}>
        {(p) => <Input {...p} type="email" autoComplete="off" {...register('email')} />}
      </Field>
      <Field label="Role" hint={ROLE_HELP[role]}>
        {(p) => (
          <Select {...p} {...register('role')}>
            {['member', 'finance', 'admin', 'auditor'].map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Line manager">
          {(p) => (
            <Select {...p} {...register('lineManagerId')}>
              <option value="">None</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.firstName} {m.lastName}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Cost centre">
          {(p) => (
            <Select {...p} {...register('defaultCostCentreId')}>
              <option value="">None</option>
              {costCentres.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {devLink && (
        <div className="rounded-xl border border-dashed border-line2 p-3 text-xs text-muted">
          <span className="font-mono uppercase">Dev mode</span> · No email service, so here's the invite link:
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-soft px-2 py-1.5 text-text">{devLink}</code>
            <button type="button" aria-label="Copy link" className="grid size-8 place-items-center rounded-full hover:bg-soft" onClick={() => navigator.clipboard?.writeText(devLink).then(() => toast.success('Copied'))}>
              <Copy className="size-4" />
            </button>
          </div>
        </div>
      )}
      <div className="flex-1" />
      <div className="flex gap-2">
        <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
          {devLink ? 'Done' : 'Cancel'}
        </Button>
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {devLink ? 'Invite another' : 'Send invite'}
        </Button>
      </div>
    </form>
  );
}

function CostCentresTab({ canEdit }) {
  const { data, isPending, error, refetch } = useCostCentres();
  const create = useCreateCostCentre();
  const update = useUpdateCostCentre();
  const [name, setName] = useState('');

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isPending) return <Skeleton className="h-60 rounded-3xl" />;

  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate({ name: name.trim() }, { onSuccess: () => (toast.success(`${name.trim()} added`), setName('')) });
  };

  return (
    <Card className="px-5">
      <CardTitle className="px-1">Cost centres</CardTitle>
      <p className="mt-1 px-1 text-[13px] text-muted">Departments or projects. Expenses and budgets can be assigned to one, so reports show spending per team.</p>
      {canEdit && (
        <form onSubmit={add} className="mt-4 flex gap-2 px-1">
          <label htmlFor="cc-name" className="sr-only">
            New cost centre name
          </label>
          <Input id="cc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Marketing" maxLength={60} />
          <Button type="submit" loading={create.isPending}>
            <Plus className="size-4" />
            Add
          </Button>
        </form>
      )}
      {data.length === 0 ? (
        <EmptyState className="mt-4">No cost centres yet.</EmptyState>
      ) : (
        <ul className="m-0 mt-3 list-none p-0">
          {data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 border-t border-line px-1 py-3 text-sm">
              <span className="flex-1 font-medium">{c.name}</span>
              <span className="text-xs text-muted2">
                {c.members} {c.members === 1 ? 'member' : 'members'}
              </span>
              {canEdit && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const next = window.prompt('Rename cost centre', c.name)?.trim();
                      if (next && next !== c.name) update.mutate({ id: c.id, name: next }, { onSuccess: () => toast.success('Renamed') });
                    }}
                  >
                    Rename
                  </Button>
                  <Button size="sm" variant="ghost" className="text-bad-fg" onClick={() => update.mutate({ id: c.id, archived: true }, { onSuccess: () => toast.success(`${c.name} archived`) })}>
                    Archive
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
