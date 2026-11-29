import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Plus } from 'lucide-react';
import { useStartDemo } from '@/api/auth';
import { useAccounts, useDashboard, useNotifications } from '@/api/workspace';
import { BudgetTicks } from '@/components/BudgetTicks';
import { BudgetGauge, CashFlowChart, CategoryDonut, TrendChart } from '@/components/charts';
import { PageHeader } from '@/components/PageHeader';
import { TransactionRow } from '@/components/TransactionRow';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { useTransactionDrawer } from '@/context/TransactionDrawerContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { formatGBP, formatLongDate, formatShortDateTime, greetingFor, splitGBP, toISODate } from '@/lib/format';
import { datePresets } from '@/lib/transactionFilters';
import { Field, Input } from '@/components/ui/Field';

const PERIODS = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'custom', label: 'Custom' },
];
const PERIOD_WORD = { week: 'this week', month: 'this month', year: 'this year', custom: 'in this range' };

/** Week → Monday to Sunday; Month → the API default (financial month); Year → calendar year. */
function rangeFor(period) {
  const now = new Date();
  if (period === 'week') {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: toISODate(monday), to: toISODate(sunday) };
  }
  if (period === 'year') return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  return undefined;
}

const daysLeft = (end) => Math.max(0, Math.ceil((new Date(end) - Date.now()) / 86_400_000));

export default function Dashboard() {
  const { user, workspace, seesMoney, isCompany, role } = useWorkspace();
  const { openNew } = useTransactionDrawer();
  const [period, setPeriod] = useState('month');
  // Custom range (scope §7): defaults to this calendar month; applied only when valid.
  const [custom, setCustom] = useState(() => {
    const p = datePresets()[0];
    return { from: p.from, to: p.to };
  });
  const customValid = !!custom.from && !!custom.to && custom.from <= custom.to;
  const range = useMemo(() => (period === 'custom' ? (customValid ? custom : undefined) : rangeFor(period)), [period, custom, customValid]);
  const { data, isPending, error, refetch, isFetching } = useDashboard(range);

  const roleLabel = isCompany && role ? ` · ${role.replace('_', ' ')}` : '';

  return (
    <>
      <PageHeader eyebrow={`${formatLongDate(new Date())}${roleLabel}`} title={`${greetingFor()}, ${user?.firstName ?? ''}`}>
        <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        <Button onClick={() => openNew()} className="max-md:hidden">
          <Plus className="size-4 text-lime" strokeWidth={2.5} />
          {isCompany && !seesMoney ? 'New expense' : 'Add transaction'}
        </Button>
      </PageHeader>

      {period === 'custom' && (
        <section aria-label="Custom date range" className="flex flex-wrap items-end gap-3 rounded-3xl bg-card p-4">
          <div className="w-44">
            <Field label="From" error={!customValid && custom.from && custom.to ? 'Must be before "To"' : undefined}>
              {(p) => <Input {...p} type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />}
            </Field>
          </div>
          <div className="w-44">
            <Field label="To">{(p) => <Input {...p} type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />}</Field>
          </div>
          <div className="flex flex-wrap gap-1.5 pb-1">
            {datePresets().map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCustom({ from: p.from, to: p.to })}
                className={cn('rounded-full px-3 py-1.5 text-[13px]', custom.from === p.from && custom.to === p.to ? 'bg-ink text-inkfg' : 'bg-soft hover:bg-seg')}
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <DashboardSkeleton />
      ) : isEmpty(data) && !user?.onboardedAt && !user?.isDemo ? (
        <Navigate to="/onboarding" replace />
      ) : isEmpty(data) ? (
        <EmptyDashboard onAdd={() => openNew()} isDemo={!!user?.isDemo} />
      ) : (
        <div className={cn('flex flex-col gap-4 transition-opacity', isFetching && 'opacity-70')} aria-busy={isFetching}>
          {seesMoney ? (
            <section className="flex flex-wrap gap-4" aria-label="Summary">
              <BalanceHero cards={data.cards} periodWord={PERIOD_WORD[period]} />
              <div className="grid flex-[1_1_260px] grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
                <IncomeCard cards={data.cards} periodWord={PERIOD_WORD[period]} />
                <SpentCard cards={data.cards} gauge={data.gauge} />
              </div>
            </section>
          ) : (
            <section className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4" aria-label="Summary">
              <SpentCard cards={data.cards} gauge={data.gauge} title="Your spending" />
            </section>
          )}

          <BudgetBanner gauge={data.gauge} budgets={data.categoryBudgets} />

          {(data.upcomingBills.length > 0 || (isCompany && data.cards.committedCount > 0)) && (
            <section className="flex flex-wrap gap-4">
              {isCompany && data.cards.committedCount > 0 && (
                <div className="flex-[1_1_260px]">
                  <StatCard label="Awaiting approval" value={formatGBP(data.cards.committed)} chip={`${data.cards.committedCount} pending`} chipClass="bg-ok-bg text-ok-fg">
                    <div className="text-xs text-muted2">
                      Committed but not yet counted against budgets.{' '}
                      <Link to="/transactions?status=pending" className="text-text underline">
                        See them
                      </Link>
                    </div>
                  </StatCard>
                </div>
              )}
              {data.upcomingBills.length > 0 && <UpcomingBills bills={data.upcomingBills} monthly={data.cards.monthlyRecurringExpenses} />}
            </section>
          )}

          <section className="flex flex-wrap gap-4">
            {seesMoney && (
              <Card className="flex-[2_1_520px]">
                <CardTitle
                  action={
                    <div className="flex gap-4 text-xs text-muted">
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-[2px] bg-ink" />
                        {isCompany ? 'Money in' : 'Income'}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-[2px] bg-lime" />
                        Spent
                      </span>
                    </div>
                  }
                >
                  Cash flow
                </CardTitle>
                <CashFlowChart data={data.charts.incomeVsExpenses} incomeLabel={isCompany ? 'Money in' : 'Income'} />
              </Card>
            )}
            <Card className="flex flex-[1_1_300px] flex-col gap-[18px]">
              <CardTitle
                action={
                  <Link to="/budgets" className="text-[13px] text-muted hover:text-text">
                    View all
                  </Link>
                }
              >
                Budgets
              </CardTitle>
              {data.categoryBudgets.length === 0 ? (
                <EmptyState className="flex-1" action={<Button size="sm" variant="outline" to="/budgets">Set a budget</Button>}>
                  No category budgets yet. Set one and you'll get an alert at 80% and 100%.
                </EmptyState>
              ) : (
                [...data.categoryBudgets]
                  .sort((a, b) => b.percentUsed - a.percentUsed)
                  .slice(0, 5)
                  .map((b) => <BudgetTicks key={b.id} name={b.categoryName ?? 'Overall'} spent={b.spent} amount={b.amount} />)
              )}
            </Card>
          </section>

          {seesMoney && (
            <section className="flex flex-wrap gap-4">
              <Card className="flex-[2_1_520px]">
                <CardTitle>Spending, last 6 months</CardTitle>
                <p className="mt-1 text-[13px] text-muted">
                  {data.cards.budgetRemaining != null
                    ? `${formatGBP(Math.max(data.cards.budgetRemaining, 0))} left in this month's budget`
                    : 'Approved spending per calendar month'}
                </p>
                <TrendChart data={data.charts.monthlyTrend} />
              </Card>
              <AlertsCard />
            </section>
          )}

          <section className="flex flex-wrap gap-4">
            <Card className="flex-[2_1_520px]">
              <CardTitle
                className="mb-2"
                action={
                  <Link to="/transactions" className="text-[13px] text-muted hover:text-text">
                    See all
                  </Link>
                }
              >
                {isCompany && !seesMoney ? 'My expenses' : 'Recent transactions'}
              </CardTitle>
              {data.recentTransactions.slice(0, 6).map((tx) => (
                <TransactionRow key={tx.id} tx={tx} />
              ))}
            </Card>
            {data.charts.expensesByCategory.length > 0 && (
              <Card className="flex flex-[1_1_300px] flex-col gap-5">
                <CardTitle>Spending by category</CardTitle>
                <CategoryDonut
                  categories={data.charts.expensesByCategory}
                  total={data.cards.totalExpenses}
                  sub={`${data.charts.expensesByCategory.length} ${data.charts.expensesByCategory.length === 1 ? 'category' : 'categories'}`}
                />
              </Card>
            )}
          </section>

          <p className="sr-only" aria-live="polite">
            Showing {workspace?.name} for {PERIOD_WORD[period]}
          </p>
        </div>
      )}
    </>
  );
}

const isEmpty = (d) => d.recentTransactions.length === 0 && d.categoryBudgets.length === 0 && !d.gauge;

function BalanceHero({ cards, periodWord }) {
  const { seesMoney } = useWorkspace();
  const { data } = useAccounts({ enabled: seesMoney });
  const accounts = data?.accounts ?? [];
  const { whole, pence } = splitGBP(cards.totalBalance ?? 0);
  const net = cards.net ?? 0;

  return (
    <div className="relative flex min-h-[260px] flex-[2_1_520px] flex-col justify-between overflow-hidden rounded-3xl bg-panel p-7 text-white">
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
        <div>
          <div className="text-sm text-panel-muted">
            Total balance{accounts.length > 1 && ` · ${accounts.length} accounts`}
          </div>
          <div className="mt-2.5 text-[clamp(40px,6vw,60px)] leading-none font-semibold tracking-[-0.045em] tabular">
            {whole}
            <span className="text-panel-muted">{pence}</span>
          </div>
          <div className={cn('mt-3.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-[5px] text-xs font-semibold', net >= 0 ? 'bg-lime text-[#0e0f0c]' : 'bg-hot text-[#0e0f0c]')}>
            {net >= 0 ? <ArrowUpRight className="size-3" strokeWidth={3} /> : <ArrowDownRight className="size-3" strokeWidth={3} />}
            {net >= 0 ? '+' : '−'}
            {formatGBP(Math.abs(net))} {periodWord}
          </div>
        </div>
        {accounts.length > 0 && (
          <ul className="m-0 flex min-w-[190px] list-none flex-col gap-2.5 p-0 text-[13px]">
            {accounts.slice(0, 4).map((a) => (
              <li key={a.id} className="flex justify-between gap-4">
                <span className="text-panel-muted">{a.name}</span>
                <span className="font-mono">{formatGBP(a.balance)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <svg viewBox="0 0 600 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[56px] w-full sm:h-[120px]" aria-hidden="true">
        <defs>
          <linearGradient id="bal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity=".28" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 92 C40 88 70 70 110 74 S180 96 220 80 S290 50 330 58 S400 78 440 52 S520 30 560 26 L600 20 L600 120 L0 120 Z" fill="url(#bal)" />
        <path d="M0 92 C40 88 70 70 110 74 S180 96 220 80 S290 50 330 58 S400 78 440 52 S520 30 560 26 L600 20" fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function StatCard({ label, value, chip, chipClass, children }) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-3xl bg-card p-[22px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted">{label}</span>
        {chip && <span className={cn('rounded-full px-2 py-[3px] font-mono text-[11px]', chipClass ?? 'bg-soft text-text2')}>{chip}</span>}
      </div>
      <div className="text-[30px] font-semibold tracking-[-0.035em] tabular">{value}</div>
      {children}
    </div>
  );
}

function Bar({ percent, className = 'bg-ink' }) {
  return (
    <div className="h-1.5 rounded-full bg-track">
      <div className={cn('h-full rounded-full', className)} style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }} />
    </div>
  );
}

function IncomeCard({ cards, periodWord }) {
  const income = cards.totalIncome ?? 0;
  const spentPct = income > 0 ? Math.round((cards.totalExpenses / income) * 100) : null;
  return (
    <StatCard
      label="Income"
      value={formatGBP(income)}
      chip={spentPct != null ? `${spentPct}% spent` : null}
      chipClass={spentPct >= 100 ? 'bg-bad-bg text-bad-fg' : spentPct >= 90 ? 'bg-warn-bg text-warn-fg' : 'bg-ok-bg text-ok-fg'}
    >
      <Bar percent={spentPct ?? 0} className={spentPct >= 90 ? 'bg-hot' : 'bg-ink'} />
      <div className="-mt-1 text-xs text-muted2">
        {income > 0 ? `${formatGBP(Math.max(income - cards.totalExpenses, 0))} not yet spent ${periodWord}` : `No income recorded ${periodWord}`}
      </div>
    </StatCard>
  );
}

function SpentCard({ cards, gauge, title = 'Spent' }) {
  const tone = { green: 'bg-ok-bg text-ok-fg', amber: 'bg-warn-bg text-warn-fg', red: 'bg-bad-bg text-bad-fg' };
  return (
    <StatCard label={title} value={formatGBP(cards.totalExpenses)} chip={gauge ? `${Math.round(gauge.percentUsed)}%` : null} chipClass={gauge && tone[gauge.status]}>
      {gauge ? (
        <div className="flex items-end justify-between gap-3">
          <div className="text-xs text-muted2">
            of {formatGBP(gauge.amount)} {gauge.period} budget
            <br />
            {gauge.remaining >= 0 ? `${formatGBP(gauge.remaining)} left` : `Over by ${formatGBP(-gauge.remaining)}`}
          </div>
          <BudgetGauge percent={gauge.percentUsed} status={gauge.status} />
        </div>
      ) : (
        <div className="text-xs text-muted2">
          No overall budget.{' '}
          <Link to="/budgets" className="text-text underline">
            Set one
          </Link>{' '}
          to see how much is left.
        </div>
      )}
    </StatCard>
  );
}

function BudgetBanner({ gauge, budgets }) {
  const candidates = [
    ...(gauge ? [{ name: 'Your overall budget', percentUsed: gauge.percentUsed, amount: gauge.amount, periodEnd: null }] : []),
    ...budgets.map((b) => ({ name: b.categoryName ?? 'Overall', percentUsed: b.percentUsed, amount: b.amount, periodEnd: b.periodEnd })),
  ].filter((b) => b.percentUsed >= 80);
  if (!candidates.length) return null;
  const top = candidates.sort((a, b) => b.percentUsed - a.percentUsed)[0];
  const left = top.periodEnd ? daysLeft(top.periodEnd) : null;
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-[#ffd9cf] bg-card py-3 pr-3 pl-4 text-sm" role="status">
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-bad-bg text-[#d13d1b]">
        <AlertTriangle className="size-4" strokeWidth={2.25} />
      </span>
      <span className="flex-1 text-pretty">
        <strong className="font-semibold">
          {top.name} is at {Math.round(top.percentUsed)}%
        </strong>{' '}
        <span className="text-muted">
          of its {formatGBP(top.amount)} budget{left != null && `, with ${left} ${left === 1 ? 'day' : 'days'} left`}.
          {candidates.length > 1 && ` ${candidates.length - 1} more ${candidates.length === 2 ? 'budget is' : 'budgets are'} over 80%.`}
        </span>
      </span>
      <Link to="/budgets" className="rounded-full bg-bg px-3.5 py-[7px] text-[13px] font-medium hover:bg-seg">
        Review
      </Link>
    </div>
  );
}

function UpcomingBills({ bills, monthly }) {
  return (
    <Card className="flex flex-[2_1_420px] flex-col gap-1.5">
      <CardTitle
        action={
          <Link to="/recurring" className="text-[13px] text-muted hover:text-text">
            Next 7 days · {formatGBP(monthly)}/month
          </Link>
        }
      >
        Upcoming bills
      </CardTitle>
      <ul className="m-0 mt-1 list-none p-0">
        {bills.slice(0, 5).map((b) => {
          const d = new Date(b.date);
          return (
            <li key={`${b.ruleId}-${b.date}`} className="flex items-center gap-3.5 border-t border-line py-2.5">
              <div className="w-11 shrink-0 rounded-xl bg-soft py-1.5 text-center leading-tight">
                <div className="text-base font-semibold">{String(d.getDate()).padStart(2, '0')}</div>
                <div className="font-mono text-[10px] text-muted2 uppercase">{d.toLocaleDateString('en-GB', { month: 'short' })}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{b.note || b.category?.name || 'Bill'}</div>
                <div className="mt-0.5 truncate text-xs text-muted2">{[b.account?.name, b.frequency].filter(Boolean).join(' · ')}</div>
              </div>
              <span className="font-mono text-sm">{formatGBP(b.amount)}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const DOT = { budget_exceeded: 'bg-hot', income_exceeded: 'bg-hot', budget_warning: 'bg-[#ffb547]', income_warning: 'bg-[#ffb547]' };

function AlertsCard() {
  const { data, isPending } = useNotifications({ limit: 4 });
  const items = data?.notifications ?? [];
  return (
    <Card className="flex flex-[1_1_300px] flex-col gap-3.5">
      <CardTitle
        action={
          <Link to="/notifications" className="text-[13px] text-muted hover:text-text">
            View all
          </Link>
        }
      >
        Alerts
      </CardTitle>
      {isPending ? (
        <Skeleton className="h-32" />
      ) : items.length === 0 ? (
        <EmptyState className="flex-1">No alerts yet. You'll hear from us when a budget reaches 80% or spending nears your income.</EmptyState>
      ) : (
        <ul className="m-0 list-none p-0">
          {items.map((n) => (
            <li key={n.id} className="flex items-start gap-3 border-t border-line pt-3 pb-1">
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', DOT[n.type] ?? 'bg-lime')} />
              <div className="min-w-0 flex-1 text-sm leading-snug">
                <span className="font-medium">{n.title}</span>
                <div className="mt-0.5 text-xs text-muted2">{formatShortDateTime(n.createdAt)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function EmptyDashboard({ onAdd, isDemo }) {
  const demo = useStartDemo();
  const { seesMoney } = useWorkspace();
  const steps = [
    { done: true, title: 'Main account created', sub: 'Add savings or cash accounts any time' },
    { done: false, title: 'Add your first transaction', sub: 'Income or an expense — takes 20 seconds' },
    { done: false, title: 'Set a monthly budget', sub: 'Alerts at 80% and 100%' },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-wrap gap-4">
        <div className="relative flex flex-[2_1_480px] flex-col gap-6 overflow-hidden rounded-3xl bg-panel p-8 text-white">
          <div className="absolute -top-20 -right-20 size-[260px] rounded-full border-40 border-[#1d1f19]" aria-hidden="true" />
          <div className="relative">
            <span className="inline-flex rounded-full bg-lime px-2.5 py-[5px] text-xs font-semibold text-[#0e0f0c]">New workspace</span>
            <h2 className="mt-4 max-w-[480px] text-[clamp(28px,4vw,40px)] leading-[1.05] text-pretty">Your money, all in one place — once you add some.</h2>
            <p className="mt-3 max-w-[440px] text-[15px] leading-normal text-panel-muted">
              Your Main account is ready. Add a transaction and set a budget, and this page fills itself in.
            </p>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <Button variant="lime" onClick={onAdd}>
              Add first transaction
            </Button>
            {seesMoney && (
              <Button variant="onPanel" to="/accounts">
                Set your current balance
              </Button>
            )}
            {!isDemo && (
              <Button variant="onPanel" onClick={() => demo.mutate()} loading={demo.isPending}>
                Try the demo instead
              </Button>
            )}
          </div>
        </div>
        <Card className="flex flex-[1_1_280px] flex-col gap-1.5">
          <h2 className="mb-2.5 text-[17px] tracking-[-0.01em]">Get set up · 1 of 3</h2>
          <ol className="m-0 list-none p-0">
            {steps.map((s, i) => (
              <li key={s.title} className="flex items-center gap-3.5 border-t border-line py-3">
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full font-mono text-[13px] font-medium', s.done ? 'bg-lime text-[#0e0f0c]' : 'bg-soft')}>
                  {s.done ? '✓' : `0${i + 1}`}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{s.title}</div>
                  <div className="mt-0.5 text-xs text-muted2">{s.sub}</div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </section>
      <section className="flex flex-wrap gap-4">
        <Card className="flex-[2_1_480px]">
          <CardTitle>Cash flow</CardTitle>
          <div className="relative mt-5 grid h-[180px] grid-cols-6 items-end gap-3" aria-hidden="true">
            {[30, 45, 38, 60, 50, 72].map((h, i) => (
              <div key={i} className="rounded-lg bg-soft" style={{ height: `${h}%` }} />
            ))}
            <div className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted">Your first month of income and spending will show here</div>
          </div>
        </Card>
        <Card className="flex flex-[1_1_280px] flex-col gap-3.5">
          <CardTitle>Budgets</CardTitle>
          <EmptyState className="flex-1" action={<Button size="sm" variant="outline" to="/budgets">Set a budget</Button>}>
            No budgets yet. Set one, and you'll get an alert at 80% and 100%.
          </EmptyState>
        </Card>
      </section>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex flex-wrap gap-4">
        <Skeleton className="h-[260px] flex-[2_1_520px] rounded-3xl" />
        <div className="grid flex-[1_1_260px] gap-4">
          <Skeleton className="h-[122px] rounded-3xl" />
          <Skeleton className="h-[122px] rounded-3xl" />
        </div>
      </div>
      <div className="flex flex-wrap gap-4">
        <Skeleton className="h-[300px] flex-[2_1_520px] rounded-3xl" />
        <Skeleton className="h-[300px] flex-[1_1_300px] rounded-3xl" />
      </div>
    </div>
  );
}
