import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { useUpdateMe } from '@/api/auth';
import { useAccounts, useCategories, useCreateBudget, useCreateTransaction, useUpdateAccount } from '@/api/workspace';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select } from '@/components/ui/Field';
import { useTransactionDrawer } from '@/context/TransactionDrawerContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { formatGBP, poundsToPence, toISODate } from '@/lib/format';

/**
 * First-run setup (scope §7): set your current balance → add income → set a
 * budget → add a first expense. Every step can be skipped; finishing (or skipping
 * everything) marks the user as onboarded so it isn't shown again.
 */
export default function Onboarding() {
  const { user, managesMoney, isCompany, workspace } = useWorkspace();
  const navigate = useNavigate();
  const updateMe = useUpdateMe();
  const { openNew } = useTransactionDrawer();

  const steps = [
    ...(managesMoney ? ['balance', 'income', 'budget'] : []),
    'expense',
  ];
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState({});
  const step = steps[index];

  const finish = () =>
    updateMe.mutate(
      { onboarded: true },
      {
        onSuccess: () => {
          toast.success("You're all set");
          navigate('/dashboard', { replace: true });
        },
      },
    );
  const next = (completed) => {
    if (completed) setDone((d) => ({ ...d, [step]: true }));
    if (index < steps.length - 1) setIndex(index + 1);
    else finish();
  };

  const LABELS = { balance: 'Current balance', income: 'Income', budget: 'Monthly budget', expense: 'First expense' };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-4">
      <div>
        <div className="eyebrow">Welcome{user?.firstName ? `, ${user.firstName}` : ''}</div>
        <h1 className="mt-2 text-[clamp(28px,4vw,40px)] leading-tight">Let's set up {isCompany ? workspace?.name : 'your money'}.</h1>
        <p className="mt-2 text-muted">A minute now and your dashboard fills itself in. You can skip any step.</p>
      </div>

      <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={i === index ? 'step' : undefined}
            className={cn('flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium', i === index ? 'bg-ink text-inkfg' : done[s] ? 'bg-ok-bg text-ok-fg' : 'bg-card text-muted')}
          >
            {done[s] && <Check className="size-3.5" strokeWidth={3} />}
            {i + 1}. {LABELS[s]}
          </li>
        ))}
      </ol>

      <Card className="flex flex-col gap-4">
        {step === 'balance' && <BalanceStep onDone={next} />}
        {step === 'income' && <IncomeStep onDone={next} />}
        {step === 'budget' && <BudgetStep onDone={next} />}
        {step === 'expense' && (
          <>
            <h2 className="m-0 text-xl">Add your first expense</h2>
            <p className="m-0 text-sm text-muted">
              {isCompany && !managesMoney
                ? 'Submit an expense for approval — snap the receipt with your phone camera. It goes to your line manager, then Finance.'
                : 'Anything you spent recently. Takes 20 seconds.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="lime"
                onClick={() => {
                  setDone((d) => ({ ...d, expense: true }));
                  openNew('expense');
                }}
              >
                Add an expense
              </Button>
              <Button onClick={finish} loading={updateMe.isPending}>
                {done.expense ? 'Finish' : 'Finish without one'}
              </Button>
            </div>
          </>
        )}
      </Card>

      <button type="button" onClick={finish} className="self-start text-sm text-muted underline hover:text-text">
        Skip setup
      </button>
    </div>
  );
}

function StepActions({ onSkip, loading, disabled, label = 'Save and continue' }) {
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={onSkip}>
        Skip
      </Button>
      <Button type="submit" className="flex-1" loading={loading} disabled={disabled}>
        {label}
      </Button>
    </div>
  );
}

function BalanceStep({ onDone }) {
  const { data } = useAccounts();
  const account = data?.accounts.find((a) => a.isDefault) ?? data?.accounts[0];
  const update = useUpdateAccount();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const pence = poundsToPence(value);
        if (Number.isNaN(pence)) return setError('Enter an amount, like 1250.00');
        if (!account) return; // still loading; the button is disabled until then
        try {
          await update.mutateAsync({ id: account.id, openingBalance: pence });
          toast.success(`${account.name} set to ${formatGBP(pence)}`);
          onDone(true);
        } catch {
          /* toast shown */
        }
      }}
    >
      <h2 className="m-0 text-xl">What's in your {account?.name ?? 'Main account'} today?</h2>
      <p className="m-0 text-sm text-muted">Your balance then moves with every transaction you add. You can add savings, cards and cash accounts later.</p>
      <Field label="Current balance (£)" error={error}>
        {(p) => <Input {...p} inputMode="decimal" placeholder="1250.00" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />}
      </Field>
      <StepActions onSkip={() => onDone(false)} loading={update.isPending} disabled={!account} />
    </form>
  );
}

function IncomeStep({ onDone }) {
  const create = useCreateTransaction();
  const categories = useCategories({ type: 'income' });
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('Salary');
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState('');

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const pence = poundsToPence(amount);
        if (!(pence > 0)) return setError('Enter an amount, like 2500');
        try {
          await create.mutateAsync({ type: 'income', amount: pence, date: toISODate(), note, ...(categoryId && { categoryId }) });
          toast.success('Income added');
          onDone(true);
        } catch {
          /* toast shown */
        }
      }}
    >
      <h2 className="m-0 text-xl">Add your income</h2>
      <p className="m-0 text-sm text-muted">Your latest pay or money in. Alerts warn you when spending nears it.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (£)" error={error}>
          {(p) => <Input {...p} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />}
        </Field>
        <Field label="Category">
          {(p) => (
            <Select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">None</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Description">{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <StepActions onSkip={() => onDone(false)} loading={create.isPending} />
    </form>
  );
}

function BudgetStep({ onDone }) {
  const create = useCreateBudget();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const pence = poundsToPence(amount);
        if (!(pence > 0)) return setError('Enter an amount, like 1500');
        try {
          await create.mutateAsync({ period: 'monthly', amount: pence });
          toast.success('Monthly budget set');
          onDone(true);
        } catch {
          /* toast shown */
        }
      }}
    >
      <h2 className="m-0 text-xl">Set a monthly budget</h2>
      <p className="m-0 text-sm text-muted">How much you want to spend in a month, in total. You'll get alerts at 80% and 100%; per-category budgets can come later.</p>
      <Field label="Monthly budget (£)" error={error}>
        {(p) => <Input {...p} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />}
      </Field>
      <StepActions onSkip={() => onDone(false)} loading={create.isPending} />
    </form>
  );
}
