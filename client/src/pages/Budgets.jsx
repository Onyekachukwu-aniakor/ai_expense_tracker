import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { useBudgets, useCategories, useCostCentres, useCreateBudget, useDeleteBudget, useUpdateBudget } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyFieldErrors } from '@/lib/api';
import { formatDate, formatGBP, penceToPounds, poundsToPence } from '@/lib/format';

const PERIOD = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

function status(p) {
  if (p >= 100) return { ring: '#c2381a', tag: '100% reached', tone: 'bad' };
  if (p >= 80) return { ring: '#ff7a59', tag: '80% alert sent', tone: 'warn' };
  return { ring: 'var(--ink)', tag: 'On track', tone: 'ok' };
}

export default function Budgets() {
  const { workspace, managesMoney } = useWorkspace();
  const { data: budgets, isPending, error, refetch } = useBudgets();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, budget = edit

  const overall = budgets?.filter((b) => !b.categoryId && !b.costCentreId) ?? [];
  const byCategory = budgets?.filter((b) => b.categoryId || b.costCentreId).sort((a, b) => b.percentUsed - a.percentUsed) ?? [];

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Budgets">
        {managesMoney && (
          <Button onClick={() => setEditing({})}>
            <Plus className="size-4 text-lime" strokeWidth={2.5} />
            New budget
          </Button>
        )}
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-48 rounded-3xl" />
          ))}
        </div>
      ) : budgets.length === 0 ? (
        <Card>
          <EmptyState
            title="No budgets yet"
            action={
              managesMoney && (
                <Button size="sm" onClick={() => setEditing({})}>
                  Create a budget
                </Button>
              )
            }
          >
            Set an overall monthly budget, or one per category. You'll get an alert at 80% and again at 100%.
          </EmptyState>
        </Card>
      ) : (
        <>
          {overall.map((b) => (
            <OverallCard key={b.id} budget={b} onEdit={managesMoney ? () => setEditing(b) : undefined} />
          ))}
          {byCategory.length > 0 && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {byCategory.map((b) => (
                <BudgetCard key={b.id} budget={b} onEdit={managesMoney ? () => setEditing(b) : undefined} />
              ))}
            </div>
          )}
        </>
      )}

      <BudgetDrawer budget={editing} existing={budgets ?? []} onClose={() => setEditing(null)} />
    </>
  );
}

function OverallCard({ budget: b, onEdit }) {
  const s = status(b.percentUsed);
  return (
    <section className="rounded-3xl bg-panel p-7 text-white">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-sm text-panel-muted">
            Overall · {PERIOD[b.period]} · {formatDate(b.periodStart)} – {formatDate(new Date(new Date(b.periodEnd) - 1))}
          </div>
          <div className="mt-2 text-[clamp(32px,5vw,48px)] leading-none font-semibold tracking-[-0.045em] tabular">
            {formatGBP(b.spent)}
            <span className="text-panel-muted"> / {formatGBP(b.available ?? b.amount)}</span>
            {b.rolledOver > 0 && <span className="ml-2 align-middle text-sm font-normal tracking-normal text-panel-muted">incl. {formatGBP(b.rolledOver)} rolled over</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Tag tone={s.tone}>{s.tag}</Tag>
          {onEdit && (
            <button type="button" onClick={onEdit} aria-label="Edit overall budget" className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20">
              <Pencil className="size-4" />
            </button>
          )}
        </div>
      </div>
      <div className="mt-6 h-3 overflow-hidden rounded-full bg-[#2c2f38]" role="meter" aria-label="Overall budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(b.percentUsed, 100)}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(b.percentUsed, 100)}%`, background: b.percentUsed >= 80 ? '#ff7a59' : 'var(--accent)' }} />
      </div>
      <div className="mt-3 text-[13px] text-panel-muted">
        {b.remaining >= 0 ? `${formatGBP(b.remaining)} left` : `Over by ${formatGBP(-b.remaining)}`} · {Math.round(b.percentUsed)}% used
      </div>
    </section>
  );
}

function BudgetCard({ budget: b, onEdit }) {
  const s = status(b.percentUsed);
  const p = Math.min(b.percentUsed, 100);
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 truncate text-[17px] tracking-[-0.01em]">{b.categoryName ?? b.costCentreName}</h2>
          {b.categoryName && b.costCentreName && <div className="text-xs text-muted">{b.costCentreName}</div>}
          <div className="mt-0.5 text-xs text-muted2">
            {PERIOD[b.period]} · resets {formatDate(b.periodEnd)}
            {b.rollover && ' · rollover on'}
          </div>
        </div>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={`Edit ${b.categoryName} budget`} className="grid size-9 shrink-0 place-items-center rounded-full bg-soft hover:bg-seg">
            <Pencil className="size-4" />
          </button>
        )}
      </div>
      <div className="flex items-center gap-5">
        <div className="relative size-24 shrink-0">
          <svg viewBox="0 0 42 42" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--track)" strokeWidth="5" />
            <circle cx="21" cy="21" r="15.915" fill="none" stroke={s.ring} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${p} 100`} />
          </svg>
          <div className="absolute inset-0 grid place-items-center font-mono text-sm font-medium">{Math.round(b.percentUsed)}%</div>
        </div>
        <div className="min-w-0">
          <div className="text-xl font-semibold tracking-[-0.03em] tabular">{formatGBP(b.spent)}</div>
          <div className="text-xs text-muted2">of {formatGBP(b.available ?? b.amount)}</div>
          {b.rolledOver > 0 && <div className="text-xs text-gain">+{formatGBP(b.rolledOver)} rolled over</div>}
          <div className={`mt-1.5 text-[13px] ${b.remaining < 0 ? 'text-bad-fg' : 'text-muted'}`}>
            {b.remaining >= 0 ? `${formatGBP(b.remaining)} left` : `Over by ${formatGBP(-b.remaining)}`}
          </div>
        </div>
      </div>
      <Tag tone={s.tone} className="self-start">
        {s.tag}
      </Tag>
    </Card>
  );
}

const schema = z.object({
  categoryId: z.string(),
  costCentreId: z.string(),
  period: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
  rollover: z.boolean(),
  amount: z.string().refine((v) => poundsToPence(v) > 0, 'Enter an amount, like 250'),
});

function BudgetDrawer({ budget, existing, onClose }) {
  const open = budget !== null;
  const isEdit = !!budget?.id;
  return (
    <Drawer open={open} onClose={onClose} title={isEdit ? `Edit ${budget.categoryName ?? budget.costCentreName ?? 'overall'} budget` : 'New budget'}>
      {open && <BudgetForm key={budget?.id ?? 'new'} budget={budget} existing={existing} onClose={onClose} />}
    </Drawer>
  );
}

function BudgetForm({ budget, existing, onClose }) {
  const isEdit = !!budget?.id;
  const categories = useCategories({ type: 'expense' });
  const costCentres = useCostCentres();
  const create = useCreateBudget();
  const update = useUpdateBudget();
  const del = useDeleteBudget();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { categoryId: budget?.categoryId ?? '', costCentreId: budget?.costCentreId ?? '', period: budget?.period ?? 'monthly', amount: isEdit ? penceToPounds(budget.amount) : '', rollover: budget?.rollover ?? false },
  });

  const taken = new Set(existing.map((b) => `${b.categoryId ?? ''}:${b.period}`));

  const onSubmit = async (v) => {
    const amount = poundsToPence(v.amount);
    try {
      const data = isEdit
        ? await update.mutateAsync({ id: budget.id, amount, period: v.period, rollover: v.rollover })
        : await create.mutateAsync({ categoryId: v.categoryId || null, costCentreId: v.costCentreId || null, period: v.period, amount, rollover: v.rollover });
      toast.success(isEdit ? 'Budget updated' : 'Budget created');
      if (data.alertsTriggered?.length) toast.warning('This budget is already over 80%.');
      onClose();
    } catch (err) {
      if (err.status === 409) setError('categoryId', { message: 'There is already a budget for this category and period. Edit that one instead.' });
      else applyFieldErrors(err, setError, ['amount', 'period', 'categoryId']);
    }
  };

  const onDelete = async () => {
    try {
      await del.mutateAsync(budget.id);
      toast.success('Budget deleted');
      onClose();
    } catch {
      /* toast shown by the query client */
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-4" noValidate>
      <Field label="Category" error={errors.categoryId?.message} hint={!isEdit ? 'Leave as "Overall" to budget all spending.' : undefined}>
        {(p) => (
          <Select {...p} disabled={isEdit} {...register('categoryId')}>
            <option value="">Overall (all spending)</option>
            {(categories.data ?? [])
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id} disabled={!isEdit && taken.has(`${c.id}:monthly`) && taken.has(`${c.id}:weekly`) && taken.has(`${c.id}:yearly`)}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}
      </Field>
      {(costCentres.data ?? []).length > 0 && (
        <Field label="Cost centre" hint={!isEdit ? 'Optional: limit this budget to one team or project.' : undefined}>
          {(p) => (
            <Select {...p} disabled={isEdit} {...register('costCentreId')}>
              <option value="">Whole company</option>
              {costCentres.data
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
      <Field label="Period" error={errors.period?.message}>
        {(p) => (
          <Select {...p} {...register('period')}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </Select>
        )}
      </Field>
      <Field label="Amount (£)" error={errors.amount?.message}>
        {(p) => <Input {...p} inputMode="decimal" placeholder="250.00" {...register('amount')} />}
      </Field>
      <label className="flex items-start gap-3 rounded-2xl bg-soft p-3.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[#0e0f0c]" {...register('rollover')} />
        <span>
          <span className="font-medium">Roll over unspent budget</span>
          <span className="block text-xs text-muted">Whatever's left at the end of a period is added to the next one.</span>
        </span>
      </label>
      <p className="text-[13px] text-muted">Alerts go out when spending reaches 80% and 100% of this amount, once per period.</p>
      <div className="flex-1" />
      <div className="flex gap-2">
        {isEdit ? (
          <Button variant="danger" size="lg" onClick={onDelete} loading={del.isPending}>
            Delete
          </Button>
        ) : (
          <Button variant="outline" size="lg" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-[1.4]" loading={isSubmitting}>
          {isEdit ? 'Save changes' : 'Create budget'}
        </Button>
      </div>
    </form>
  );
}
