import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react';
import { useApprovalsReport, useExportUrl, useSummaryReport } from '@/api/workspace';
import { CashFlowChart } from '@/components/charts';
import { PageHeader } from '@/components/PageHeader';
import { TransactionRow } from '@/components/TransactionRow';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { formatGBP, toISODate } from '@/lib/format';

const SEES_ALL = ['owner', 'admin', 'finance', 'auditor'];

export default function Reports() {
  const { workspace, isCompany, role } = useWorkspace();
  const [tab, setTab] = useState('summary');
  const showApprovals = isCompany && SEES_ALL.includes(role);

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Reports">
        {showApprovals && (
          <Segmented
            label="Report"
            options={[
              { value: 'summary', label: 'Summary' },
              { value: 'approvals', label: 'Approvals' },
            ]}
            value={tab}
            onChange={setTab}
            className="print:hidden"
          />
        )}
        <Button variant="outline" onClick={() => window.print()} className="print:hidden">
          <Printer className="size-4" />
          Print / Save PDF
        </Button>
      </PageHeader>
      {tab === 'approvals' && showApprovals ? <ApprovalsReport /> : <SummaryReport />}
    </>
  );
}

/** Moves a reference date by one month or year. */
function shift(ref, period, by) {
  const d = new Date(ref);
  if (period === 'yearly') d.setFullYear(d.getFullYear() + by);
  else d.setMonth(d.getMonth() + by, Math.min(d.getDate(), 28));
  return d;
}

function PeriodNav({ period, setPeriod, refDate, setRefDate, label }) {
  const isCurrent = shift(refDate, period, 1) > new Date();
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Segmented
        label="Period"
        options={[
          { value: 'monthly', label: 'Month' },
          { value: 'yearly', label: 'Year' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      <div className="flex items-center gap-1 rounded-full bg-card p-1">
        <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-soft" onClick={() => setRefDate(shift(refDate, period, -1))} aria-label="Previous period">
          <ChevronLeft className="size-4" />
        </button>
        <span className="min-w-36 text-center text-sm font-medium">{label}</span>
        <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-soft disabled:opacity-30" onClick={() => setRefDate(shift(refDate, period, 1))} disabled={isCurrent} aria-label="Next period">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

const rangeLabel = (from, to, period) => {
  const a = new Date(from);
  const b = new Date(new Date(to) - 1);
  if (period === 'yearly') return String(a.getFullYear());
  const sameMonth = a.getDate() === 1;
  return sameMonth
    ? a.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : `${a.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
};

function Change({ now, before, invert = false }) {
  if (before == null || now == null || before === 0) return <span className="text-xs text-muted2">No earlier data</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const good = invert ? pct <= 0 : pct >= 0;
  return (
    <span className={cn('text-xs', pct === 0 ? 'text-muted2' : good ? 'text-gain' : 'text-bad-fg')}>
      {pct > 0 ? '+' : pct < 0 ? '−' : ''}
      {Math.abs(pct)}% vs previous
    </span>
  );
}

function Kpi({ label, value, children }) {
  return (
    <div className="rounded-3xl bg-card p-[22px]">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-2 text-[28px] font-semibold tracking-[-0.035em] tabular">{value}</div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function SummaryReport() {
  const { isCompany, seesMoney } = useWorkspace();
  const [period, setPeriod] = useState('monthly');
  const [refDate, setRefDate] = useState(() => new Date());
  const params = useMemo(() => ({ period, ref: toISODate(refDate) }), [period, refDate]);
  const { data, isPending, error, refetch, isFetching } = useSummaryReport(params);
  const exportUrl = useExportUrl();

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isPending) return <Skeleton className="h-96 rounded-3xl" />;

  const t = data.totals;
  const p = data.previous;
  const label = rangeLabel(data.range.from, data.range.to, period);
  const csv = exportUrl({ from: toISODate(data.range.from), to: toISODate(new Date(new Date(data.range.to) - 1)) });

  return (
    <div className={cn('flex flex-col gap-4 transition-opacity', isFetching && 'opacity-70')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodNav period={period} setPeriod={setPeriod} refDate={refDate} setRefDate={setRefDate} label={label} />
        <Button variant="outline" size="sm" href={csv} download className="print:hidden">
          <Download className="size-4" />
          Export these transactions (CSV)
        </Button>
      </div>
      <h2 className="m-0 hidden text-2xl print:block">Summary · {label}</h2>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4" aria-label="Key figures">
        {seesMoney && (
          <Kpi label="Income" value={formatGBP(t.income)}>
            <Change now={t.income} before={p.income} />
          </Kpi>
        )}
        <Kpi label={seesMoney ? 'Spent' : 'Your spending'} value={formatGBP(t.expenses)}>
          <Change now={t.expenses} before={p.expenses} invert />
        </Kpi>
        {seesMoney && (
          <Kpi label="Net savings" value={`${t.net < 0 ? '−' : ''}${formatGBP(Math.abs(t.net))}`}>
            <span className="text-xs text-muted2">{t.savingsRate != null ? `Savings rate ${t.savingsRate}%` : 'No income recorded'}</span>
          </Kpi>
        )}
        <Kpi label="Average daily spend" value={formatGBP(t.averageDailySpend)}>
          <span className="text-xs text-muted2">{t.count} transactions</span>
        </Kpi>
      </section>

      {seesMoney && (
        <Card>
          <CardTitle>{period === 'yearly' ? 'Income vs spending by month' : 'Income vs spending by day'}</CardTitle>
          <CashFlowChart data={data.series} incomeLabel="Income" />
        </Card>
      )}

      <section className="flex flex-wrap items-start gap-4">
        <Card className="flex-[2_1_480px]">
          <CardTitle>Spending by category</CardTitle>
          {data.byCategory.length === 0 ? (
            <EmptyState className="mt-4">No spending in this period.</EmptyState>
          ) : (
            <table className="mt-3 w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] tracking-[0.08em] text-muted2 uppercase">
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 text-right font-medium">This period</th>
                  <th className="hidden py-2 text-right font-medium sm:table-cell">Previous</th>
                  <th className="py-2 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {data.byCategory.map((c) => (
                  <tr key={c.categoryId ?? c.name} className="border-t border-line">
                    <td className="py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: c.color }} />
                        <span className="truncate">{c.name}</span>
                        <span className="text-xs text-muted2">{c.share}%</span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono">{formatGBP(c.total)}</td>
                    <td className="hidden py-2.5 text-right font-mono text-muted sm:table-cell">{formatGBP(c.previous)}</td>
                    <td className="py-2.5 text-right">
                      {c.changePercent == null ? (
                        <Tag tone="info">New</Tag>
                      ) : (
                        <Tag tone={c.changePercent > 0 ? 'bad' : c.changePercent < 0 ? 'ok' : 'neutral'}>
                          {c.changePercent > 0 ? '+' : ''}
                          {c.changePercent}%
                        </Tag>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div className="flex flex-[1_1_300px] flex-col gap-4">
          <Card>
            <CardTitle action={<Link to="/budgets" className="text-[13px] text-muted print:hidden">Budgets</Link>}>Budget performance</CardTitle>
            {data.budgets.length === 0 ? (
              <EmptyState className="mt-3">No budgets set.</EmptyState>
            ) : (
              <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
                {data.budgets.map((b) => (
                  <li key={b.id}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate font-medium">
                        {b.categoryName ?? b.costCentreName ?? 'Overall'} <span className="font-normal text-muted2">· {b.period}</span>
                      </span>
                      <span className="font-mono text-xs text-muted">{Math.round(b.percentUsed)}%</span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-track">
                      <div className={cn('h-full rounded-full', b.percentUsed >= 100 ? 'bg-bad-fg' : b.percentUsed >= 80 ? 'bg-hot' : 'bg-ink')} style={{ width: `${Math.min(b.percentUsed, 100)}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-muted2">
                      {formatGBP(b.spent)} of {formatGBP(b.amount)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {isCompany && data.byCostCentre.length > 0 && (
            <Card>
              <CardTitle>Cost centres</CardTitle>
              <ul className="m-0 mt-3 flex list-none flex-col p-0 text-sm">
                {data.byCostCentre.map((c) => (
                  <li key={c.costCentreId ?? 'none'} className="flex justify-between border-t border-line py-2.5">
                    <span>{c.name}</span>
                    <span className="font-mono">{formatGBP(c.total)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </section>

      {data.topExpenses.length > 0 && (
        <Card>
          <CardTitle className="mb-2">Largest expenses</CardTitle>
          {data.topExpenses.map((tx) => (
            <TransactionRow key={tx.id} tx={tx} showPerson={isCompany} />
          ))}
        </Card>
      )}
    </div>
  );
}

const STATUS_ROWS = [
  ['approved', 'Approved', 'ok'],
  ['pending_manager', 'With manager', 'info'],
  ['pending_finance', 'With Finance', 'warn'],
  ['returned', 'Returned', 'bad'],
  ['rejected', 'Rejected', 'bad'],
];

function ApprovalsReport() {
  const [period, setPeriod] = useState('monthly');
  const [refDate, setRefDate] = useState(() => new Date());
  const params = useMemo(() => {
    const d = new Date(refDate);
    const from = period === 'yearly' ? new Date(d.getFullYear(), 0, 1) : new Date(d.getFullYear(), d.getMonth(), 1);
    const to = period === 'yearly' ? new Date(d.getFullYear(), 11, 31) : new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: toISODate(from), to: toISODate(to) };
  }, [period, refDate]);
  const { data, isPending, error, refetch, isFetching } = useApprovalsReport(params);
  const label = period === 'yearly' ? String(refDate.getFullYear()) : refDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isPending) return <Skeleton className="h-96 rounded-3xl" />;

  const hours = data.averageApprovalHours;
  return (
    <div className={cn('flex flex-col gap-4 transition-opacity', isFetching && 'opacity-70')}>
      <PeriodNav period={period} setPeriod={setPeriod} refDate={refDate} setRefDate={setRefDate} label={label} />
      <h2 className="m-0 hidden text-2xl print:block">Approvals · {label}</h2>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
        {STATUS_ROWS.map(([key, name, tone]) => (
          <div key={key} className="rounded-3xl bg-card p-5">
            <Tag tone={tone}>{name}</Tag>
            <div className="mt-3 text-2xl font-semibold tracking-[-0.03em]">{data.byStatus[key]?.count ?? 0}</div>
            <div className="font-mono text-xs text-muted2">{formatGBP(data.byStatus[key]?.total ?? 0)}</div>
          </div>
        ))}
        <div className="rounded-3xl bg-panel p-5 text-white">
          <div className="text-sm text-panel-muted">Average time to approve</div>
          <div className="mt-3 text-2xl font-semibold tracking-[-0.03em]">{hours == null ? '—' : hours < 48 ? `${hours} h` : `${Math.round((hours / 24) * 10) / 10} days`}</div>
          <div className="text-xs text-panel-muted">{data.approvedCount} approved</div>
        </div>
      </section>

      <section className="flex flex-wrap items-start gap-4">
        <Card className="flex-[2_1_480px] overflow-x-auto">
          <CardTitle>By person</CardTitle>
          {data.byPerson.length === 0 ? (
            <EmptyState className="mt-3">No expenses submitted in this period.</EmptyState>
          ) : (
            <table className="mt-3 w-full min-w-[480px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] tracking-[0.08em] text-muted2 uppercase">
                  <th className="py-2 font-medium">Person</th>
                  <th className="py-2 text-right font-medium">Claims</th>
                  <th className="py-2 text-right font-medium">Total</th>
                  <th className="py-2 text-right font-medium">Approved</th>
                  <th className="py-2 text-right font-medium">Pending</th>
                  <th className="py-2 text-right font-medium">Returned / rejected</th>
                </tr>
              </thead>
              <tbody>
                {data.byPerson.map((p) => (
                  <tr key={p.userId} className="border-t border-line">
                    <td className="py-2.5 font-medium">{p.name}</td>
                    <td className="py-2.5 text-right">{p.count}</td>
                    <td className="py-2.5 text-right font-mono">{formatGBP(p.total)}</td>
                    <td className="py-2.5 text-right">{p.approved}</td>
                    <td className="py-2.5 text-right">{p.pending}</td>
                    <td className="py-2.5 text-right">
                      {p.returned} / {p.rejected}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="flex flex-[1_1_300px] flex-col gap-4">
          <Card>
            <CardTitle>By approver</CardTitle>
            {data.byApprover.length === 0 ? (
              <EmptyState className="mt-3">No approval actions yet.</EmptyState>
            ) : (
              <ul className="m-0 mt-3 list-none p-0 text-sm">
                {data.byApprover.map((a) => (
                  <li key={a.userId} className="flex justify-between gap-3 border-t border-line py-2.5">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-xs text-muted">
                      {a.approve} approved · {a.return} returned · {a.reject} rejected
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardTitle>By cost centre</CardTitle>
            <ul className="m-0 mt-3 list-none p-0 text-sm">
              {data.byCostCentre.map((c) => (
                <li key={c.costCentreId ?? 'none'} className="flex justify-between gap-3 border-t border-line py-2.5">
                  <span>{c.name}</span>
                  <span className="text-right">
                    <span className="font-mono">{formatGBP(c.total)}</span>
                    {c.pending > 0 && <span className="block text-xs text-muted2">{formatGBP(c.pending)} pending</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </section>
      <p className="text-[13px] text-muted print:hidden">
        Reimbursement totals are on the <Link to="/reimbursements" className="text-text underline">Reimbursements</Link> page.
      </p>
    </div>
  );
}
