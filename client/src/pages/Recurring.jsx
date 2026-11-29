import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pause, Pencil, Play, Plus, SkipForward } from 'lucide-react';
import { useAccounts, useCategories, useCostCentres, useCreateRecurring, useDeleteRecurring, useRecurring, useRecurringAction, useUpdateRecurring } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Timeline } from '@/components/Timeline';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatGBP, penceToPounds, poundsToPence, toISODate } from '@/lib/format';

const FREQ = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const every = (r) => (r.interval > 1 ? `Every ${r.interval} ${FREQ[r.frequency]}s` : { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }[r.frequency]);

function ruleState(r) {
  if (r.status === 'pending_manager') return ['With manager', 'info'];
  if (r.status === 'pending_finance') return ['With Finance', 'warn'];
  if (r.status === 'returned') return ['Returned', 'bad'];
  if (r.status === 'rejected') return ['Rejected', 'bad'];
  if (r.status === 'draft') return ['Draft', 'neutral'];
  if (!r.nextRunAt) return ['Ended', 'neutral'];
  if (r.paused) return ['Paused', 'warn'];
  return ['Active', 'ok'];
}

export default function Recurring() {
  const { workspace, seesMoney, canWrite, isCompany } = useWorkspace();
  const { data, isPending, error, refetch } = useRecurring();
  const [editing, setEditing] = useState(null); // null closed, {} new, rule = edit

  const rules = data?.rules ?? [];
  const active = rules.filter((r) => ruleState(r)[0] === 'Active');

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title={isCompany ? 'Recurring' : 'Recurring & bills'}>
        {canWrite && (
          <Button onClick={() => setEditing({})}>
            <Plus className="size-4 text-lime" strokeWidth={2.5} />
            New recurring
          </Button>
        )}
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <>
          <section className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4" aria-label="Summary">
            <Stat label="Recurring spending" value={formatGBP(data.monthlyExpenses)} note="per month, approved and active" />
            {seesMoney && <Stat label="Recurring income" value={formatGBP(data.monthlyIncome)} note="per month" />}
            <Stat label="Active series" value={String(active.length)} note={`${rules.length - active.length} paused, pending or ended`} />
          </section>

          <section className="flex flex-wrap items-start gap-4">
            <Card className="flex flex-[1_1_320px] flex-col gap-1.5">
              <CardTitle action={<span className="text-xs text-muted2">Next 30 days</span>}>{isCompany ? 'Upcoming' : 'Upcoming bills'}</CardTitle>
              {data.upcoming.length === 0 ? (
                <EmptyState className="mt-3">Nothing due in the next 30 days.</EmptyState>
              ) : (
                <ul className="m-0 mt-2 list-none p-0">
                  {data.upcoming.slice(0, 12).map((u) => {
                    const d = new Date(u.date);
                    return (
                      <li key={`${u.ruleId}-${u.date}`} className="flex items-center gap-3.5 border-t border-line py-2.5">
                        <div className="w-11 shrink-0 rounded-xl bg-soft py-1.5 text-center leading-tight">
                          <div className="text-base font-semibold">{String(d.getDate()).padStart(2, '0')}</div>
                          <div className="font-mono text-[10px] text-muted2 uppercase">{d.toLocaleDateString('en-GB', { month: 'short' })}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{u.note || u.category?.name || u.type}</div>
                          <div className="mt-0.5 truncate text-xs text-muted2">
                            {[u.account?.name, u.category?.name].filter(Boolean).join(' · ') || u.type}
                          </div>
                        </div>
                        <span className={cn('font-mono text-sm', u.type === 'income' && 'text-gain')}>
                          {u.type === 'income' ? '+' : ''}
                          {formatGBP(u.amount)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="flex-[2_1_480px] px-5">
              <CardTitle className="px-1">All series</CardTitle>
              {rules.length === 0 ? (
                <EmptyState
                  className="mt-4"
                  title="No recurring items yet"
                  action={canWrite && <Button size="sm" onClick={() => setEditing({})}>Add rent, a subscription or your salary</Button>}
                >
                  They post automatically on their due date and appear in upcoming bills.
                </EmptyState>
              ) : (
                <ul className="m-0 mt-2 list-none p-0">
                  {rules.map((r) => (
                    <RuleRow key={r.id} rule={r} onEdit={() => setEditing(r)} />
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}

      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Edit recurring item' : 'New recurring item'}>
        {editing !== null && <RuleForm key={editing.id ?? 'new'} rule={editing.id ? editing : null} onClose={() => setEditing(null)} />}
      </Drawer>
    </>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="rounded-3xl bg-card p-[22px]">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-2 text-[28px] font-semibold tracking-[-0.035em] tabular">{value}</div>
      <div className="mt-1 text-xs text-muted2">{note}</div>
    </div>
  );
}

function RuleRow({ rule: r, onEdit }) {
  const { user, managesMoney, isCompany } = useWorkspace();
  const act = useRecurringAction();
  const del = useDeleteRecurring();
  const [state, tone] = ruleState(r);
  const mine = r.createdBy?.id === user?.id;
  const { canWrite } = useWorkspace();
  const canChange = canWrite && (!isCompany || mine || managesMoney);
  const pending = ['pending_manager', 'pending_finance'].includes(r.status);

  const run = (action, body = {}, msg) => act.mutate({ id: r.id, action, ...body }, { onSuccess: () => toast.success(msg) });

  return (
    <li className="flex flex-col gap-2 border-t border-line px-1 py-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">{r.note || r.categoryId?.name || r.type}</span>
            <Tag tone={tone}>{state}</Tag>
          </div>
          <div className="mt-0.5 text-xs text-muted2">
            {every(r)}
            {r.nextRunAt && !r.paused && r.status === 'approved' ? ` · next ${formatDate(r.nextRunAt)}` : ''}
            {r.endDate ? ` · until ${formatDate(r.endDate)}` : r.maxOccurrences ? ` · ${r.maxOccurrences} times` : ''}
            {r.postedCount ? ` · posted ${r.postedCount}×` : ''}
            {isCompany && r.createdBy ? ` · ${r.createdBy.firstName}` : ''}
          </div>
        </div>
        <span className={cn('font-mono text-sm font-medium', r.type === 'income' && 'text-gain')}>
          {r.type === 'income' ? '+' : r.type === 'expense' ? '−' : ''}
          {formatGBP(r.amount)}
        </span>
      </div>
      {canChange && (
        <div className="flex flex-wrap gap-1.5">
          {r.status === 'approved' && r.nextRunAt && (
            <>
              <Button size="sm" variant="outline" onClick={() => run('pause', { paused: !r.paused }, r.paused ? 'Resumed' : 'Paused')}>
                {r.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                {r.paused ? 'Resume' : 'Pause'}
              </Button>
              {!r.paused && (
                <Button size="sm" variant="outline" onClick={() => run('skip', {}, 'Next occurrence skipped')}>
                  <SkipForward className="size-3.5" />
                  Skip next
                </Button>
              )}
            </>
          )}
          {mine && ['draft', 'returned'].includes(r.status) && (
            <Button size="sm" variant="lime" onClick={() => run('submit', {}, 'Submitted for approval')}>
              Submit for approval
            </Button>
          )}
          {mine && pending && (
            <Button size="sm" variant="outline" onClick={() => run('withdraw', {}, 'Withdrawn to draft')}>
              Withdraw
            </Button>
          )}
          {!pending && (
            <Button size="sm" variant="outline" onClick={onEdit}>
              <Pencil className="size-3.5" />
              Edit
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-bad-fg"
            loading={del.isPending}
            onClick={() => {
              if (window.confirm('Stop this series? Transactions already posted stay.')) del.mutate(r.id, { onSuccess: () => toast.success('Series stopped') });
            }}
          >
            Stop
          </Button>
        </div>
      )}
      {r.status === 'returned' && (
        <div className="rounded-2xl bg-soft p-3">
          <Timeline kind="recurring" id={r.id} />
        </div>
      )}
    </li>
  );
}

const schema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer']),
    amount: z.string().refine((v) => poundsToPence(v) > 0, 'Enter an amount, like 9.99'),
    note: z.string().max(500),
    categoryId: z.string(),
    accountId: z.string(),
    toAccountId: z.string(),
    costCentreId: z.string(),
    paidBy: z.enum(['company', 'personal']),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
    interval: z.coerce.number().int().min(1).max(12),
    startDate: z.string().min(1, 'Pick a start date'),
    ends: z.enum(['never', 'on', 'after']),
    endDate: z.string(),
    maxOccurrences: z.string(),
  })
  .superRefine((d, ctx) => {
    if (d.type === 'expense' && !d.categoryId) ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category' });
    if (d.type === 'transfer' && (!d.accountId || !d.toAccountId)) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose both accounts' });
    if (d.type === 'transfer' && d.accountId && d.accountId === d.toAccountId) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Pick a different account' });
    if (d.ends === 'on' && !d.endDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Pick an end date' });
    if (d.ends === 'on' && d.endDate && d.endDate < d.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Must be after the start date' });
    if (d.ends === 'after' && !(Number(d.maxOccurrences) >= 1)) ctx.addIssue({ code: 'custom', path: ['maxOccurrences'], message: 'Enter how many times' });
  });

const idOf = (ref) => (ref && typeof ref === 'object' ? ref.id : ref) ?? '';

function RuleForm({ rule, onClose }) {
  const editing = !!rule;
  const { isCompany, managesMoney, seesMoney } = useWorkspace();
  const create = useCreateRecurring();
  const update = useUpdateRecurring();
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      type: rule?.type ?? 'expense',
      amount: rule ? penceToPounds(rule.amount) : '',
      note: rule?.note ?? '',
      categoryId: idOf(rule?.categoryId),
      accountId: idOf(rule?.accountId),
      toAccountId: idOf(rule?.toAccountId),
      costCentreId: idOf(rule?.costCentreId),
      paidBy: rule?.paidBy ?? 'company',
      frequency: rule?.frequency ?? 'monthly',
      interval: rule?.interval ?? 1,
      startDate: toISODate(rule?.startDate ?? new Date()),
      ends: rule?.endDate ? 'on' : rule?.maxOccurrences ? 'after' : 'never',
      endDate: rule?.endDate ? toISODate(rule.endDate) : '',
      maxOccurrences: rule?.maxOccurrences ? String(rule.maxOccurrences) : '',
    },
  });
  const [type, ends] = useWatch({ control, name: ['type', 'ends'] });
  const categories = useCategories({ type: type === 'income' ? 'income' : 'expense' });
  const accounts = useAccounts({ enabled: seesMoney });
  const costCentres = useCostCentres();
  const approvalFlow = isCompany && type === 'expense';
  const accountList = (accounts.data?.accounts ?? []).filter((a) => !a.archived);

  const onSubmit = async (v) => {
    const end = v.ends === 'on' ? { endDate: v.endDate, maxOccurrences: null } : v.ends === 'after' ? { endDate: null, maxOccurrences: Number(v.maxOccurrences) } : { endDate: null, maxOccurrences: null };
    try {
      if (editing) {
        const r = await update.mutateAsync({
          id: rule.id,
          amount: poundsToPence(v.amount),
          note: v.note.trim(),
          ...(v.type !== 'transfer' && v.categoryId && { categoryId: v.categoryId }),
          ...(v.accountId && v.type !== 'transfer' && !(approvalFlow && !managesMoney) && { accountId: v.accountId }),
          ...end,
        });
        toast.success(r.sentForApproval ? 'Saved — the change needs approval again' : 'Saved');
      } else {
        const r = await create.mutateAsync({
          type: v.type,
          amount: poundsToPence(v.amount),
          note: v.note.trim(),
          frequency: v.frequency,
          interval: v.interval,
          startDate: v.startDate,
          ...end,
          ...(v.type !== 'transfer' && v.categoryId && { categoryId: v.categoryId }),
          ...(v.accountId && { accountId: v.accountId }),
          ...(v.type === 'transfer' && { toAccountId: v.toAccountId }),
          ...(approvalFlow && { paidBy: v.paidBy }),
          ...(isCompany && v.type !== 'transfer' && v.costCentreId && { costCentreId: v.costCentreId }),
        });
        if (r.rule.status.startsWith('pending')) toast.success('Submitted for approval. It starts posting once approved.');
        else toast.success(r.posted ? `Created — ${r.posted} past ${r.posted === 1 ? 'occurrence' : 'occurrences'} posted` : 'Created');
      }
      onClose();
    } catch (err) {
      applyFieldErrors(err, setError);
    }
  };

  const typeOptions = [{ value: 'expense', label: 'Expense' }, ...(managesMoney ? [{ value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }] : [])];

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4" noValidate>
      {!editing && typeOptions.length > 1 && (
        <Segmented label="Type" size="lg" className="bg-soft" options={typeOptions} value={type} onChange={(t) => (setValue('type', t), setValue('categoryId', ''))} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (£)" error={errors.amount?.message}>
          {(p) => <Input {...p} inputMode="decimal" placeholder="9.99" {...register('amount')} />}
        </Field>
        {type !== 'transfer' && (
          <Field label="Category" error={errors.categoryId?.message}>
            {(p) => (
              <Select {...p} {...register('categoryId')}>
                <option value="">{type === 'income' ? 'None' : 'Choose…'}</option>
                {(categories.data ?? [])
                  .filter((c) => !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      <Field label="Description" error={errors.note?.message}>
        {(p) => <Input {...p} placeholder="e.g. Rent, Netflix, Salary" {...register('note')} />}
      </Field>

      {!editing && (
        <>
          <div className="grid grid-cols-[1fr_1.4fr] gap-3">
            <Field label="Every">
              {(p) => <Input {...p} type="number" min={1} max={12} {...register('interval')} />}
            </Field>
            <Field label="Repeats">
              {(p) => (
                <Select {...p} {...register('frequency')}>
                  <option value="daily">Day(s)</option>
                  <option value="weekly">Week(s)</option>
                  <option value="monthly">Month(s)</option>
                  <option value="yearly">Year(s)</option>
                </Select>
              )}
            </Field>
          </div>
          <Field label="First date" error={errors.startDate?.message} hint="A past date posts the missed occurrences straight away.">
            {(p) => <Input {...p} type="date" {...register('startDate')} />}
          </Field>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Ends">
          {(p) => (
            <Select {...p} {...register('ends')}>
              <option value="never">Never</option>
              <option value="on">On a date</option>
              <option value="after">After a number of times</option>
            </Select>
          )}
        </Field>
        {ends === 'on' && (
          <Field label="End date" error={errors.endDate?.message}>
            {(p) => <Input {...p} type="date" {...register('endDate')} />}
          </Field>
        )}
        {ends === 'after' && (
          <Field label="Times" error={errors.maxOccurrences?.message}>
            {(p) => <Input {...p} type="number" min={1} {...register('maxOccurrences')} />}
          </Field>
        )}
      </div>

      {seesMoney && (type === 'transfer' || !(approvalFlow && !managesMoney)) && accountList.length > 0 && (
        <Field label={type === 'transfer' ? 'From account' : 'Account'} error={errors.accountId?.message}>
          {(p) => (
            <Select {...p} {...register('accountId')} disabled={editing && type === 'transfer'}>
              <option value="">{type === 'transfer' ? 'Choose…' : approvalFlow ? 'Finance assigns it' : 'Default account'}</option>
              {accountList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {type === 'transfer' && !editing && (
        <Field label="To account" error={errors.toAccountId?.message}>
          {(p) => (
            <Select {...p} {...register('toAccountId')}>
              <option value="">Choose…</option>
              {accountList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {approvalFlow && !editing && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Paid by">
            {(p) => (
              <Select {...p} {...register('paidBy')}>
                <option value="company">Company</option>
                <option value="personal">Me — reimburse me</option>
              </Select>
            )}
          </Field>
          {(costCentres.data ?? []).length > 0 && (
            <Field label="Cost centre">
              {(p) => (
                <Select {...p} {...register('costCentreId')}>
                  <option value="">My default</option>
                  {costCentres.data.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </div>
      )}
      {approvalFlow && (
        <p className="text-xs text-muted2">
          Approved once by your line manager and Finance, then each occurrence posts automatically. Changing the amount or category later needs approval again.
        </p>
      )}

      <div className="flex-1" />
      <div className="flex gap-2">
        <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {editing ? 'Save changes' : approvalFlow ? 'Submit for approval' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
