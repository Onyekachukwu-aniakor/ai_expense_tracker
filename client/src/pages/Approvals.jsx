import { useEffect, useState } from 'react';
import { CheckCheck, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import { useAccounts, useApprovalAction, useApprovals, useBulkApprove } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Timeline } from '@/components/Timeline';
import { ReceiptPreview } from '@/components/Receipt';
import { ALERT_TEXT } from '@/components/TransactionDrawer';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Field, Select, Textarea } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { formatDate, formatGBP, initials } from '@/lib/format';

const FREQ = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const person = (i) => (i.createdBy ? `${i.createdBy.firstName} ${i.createdBy.lastName}` : 'Someone');

export default function Approvals() {
  const { workspace, isCompany } = useWorkspace();
  const { data, isPending, error, refetch } = useApprovals();
  const [selectedId, setSelectedId] = useState(null);
  const [checked, setChecked] = useState(() => new Set());
  const bulk = useBulkApprove();
  const items = data?.items ?? [];
  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  // Drop checks for items that left the inbox.
  useEffect(() => {
    setChecked((c) => new Set([...c].filter((id) => items.some((i) => i.id === id))));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isCompany) {
    return (
      <>
        <PageHeader eyebrow={workspace?.name} title="Approvals" />
        <Card>
          <EmptyState title="Approvals are for company workspaces">Switch to a company workspace, or create one from the workspace menu.</EmptyState>
        </Card>
      </>
    );
  }

  const toggle = (id) =>
    setChecked((c) => {
      const next = new Set(c);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const bulkApprove = () =>
    bulk.mutate(
      { ids: [...checked] },
      {
        onSuccess: (r) => {
          if (r.approved.length) toast.success(`${r.approved.length} approved`);
          if (r.skipped.length) toast.warning(`${r.skipped.length} skipped: ${r.skipped[0].reason}`);
          setChecked(new Set());
        },
      },
    );

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Approvals">
        {checked.size > 0 && (
          <Button variant="lime" onClick={bulkApprove} loading={bulk.isPending}>
            <CheckCheck className="size-4" />
            Approve {checked.size} selected
          </Button>
        )}
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Skeleton className="h-80 rounded-3xl" />
          <Skeleton className="h-80 rounded-3xl" />
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="Nothing waiting for you">
            Expenses from your direct reports, and items waiting for Finance (if you're in Finance or the Owner), appear here.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card className="px-3 py-3">
            <div className="flex items-center justify-between px-3 pt-1 pb-2 text-[13px] text-muted">
              <span>
                {items.length} waiting · {data.counts.manager} as line manager · {data.counts.finance} for Finance
              </span>
            </div>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {items.map((i) => (
                <li key={i.id}>
                  <div className={cn('flex items-center gap-3 rounded-2xl p-3', selected?.id === i.id ? 'bg-soft' : 'hover:bg-soft/60')}>
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-[#0e0f0c]"
                      checked={checked.has(i.id)}
                      onChange={() => toggle(i.id)}
                      aria-label={`Select ${i.note || 'expense'} for bulk approval`}
                    />
                    <button type="button" onClick={() => setSelectedId(i.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-current={selected?.id === i.id}>
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-seg text-xs font-semibold">{initials(i.createdBy?.firstName, i.createdBy?.lastName)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                          {i.kind === 'recurring' && <Repeat className="size-3.5 shrink-0 text-muted" aria-label="Recurring" />}
                          {i.note || i.categoryId?.name || 'Expense'}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted2">
                          {person(i)} · {i.costCentreId?.name ?? i.categoryId?.name ?? ''}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="font-mono text-sm">{formatGBP(i.amount)}</span>
                        <Tag tone={i.overdue ? 'bad' : 'neutral'}>
                          {i.waitingDays === 0 ? 'Today' : `${i.waitingDays} ${i.waitingDays === 1 ? 'day' : 'days'}`}
                          {i.overdue && ' · overdue'}
                        </Tag>
                      </span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {selected && <ApprovalDetail key={selected.id} item={selected} />}
        </div>
      )}
    </>
  );
}

function ApprovalDetail({ item }) {
  const { role } = useWorkspace();
  const finance = item.step === 'finance';
  const accounts = useAccounts({ enabled: finance && ['finance', 'owner'].includes(role) });
  const [accountId, setAccountId] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const action = useApprovalAction();

  const run = (kind) => {
    if ((kind === 'return' || kind === 'reject') && !comment.trim()) {
      setError(kind === 'return' ? 'Say what needs changing' : 'Give a reason');
      return;
    }
    if (kind === 'approve' && item.needsAccount && !accountId) {
      setError('Choose the company account this was paid from');
      return;
    }
    setError('');
    action.mutate(
      { id: item.id, action: kind, comment: comment.trim() || undefined, ...(kind === 'approve' && accountId && { accountId }) },
      {
        onSuccess: (r) => {
          const msg = {
            approve: r.final ? 'Approved' : 'Approved — sent to Finance',
            return: 'Returned for changes',
            reject: 'Rejected',
          }[kind];
          toast.success(msg);
          for (const a of r.alertsTriggered ?? []) toast.warning(ALERT_TEXT[a] ?? 'A budget alert was triggered.');
        },
      },
    );
  };

  const facts = [
    ['Submitted by', person(item)],
    ['Date', item.date ? formatDate(item.date) : item.startDate ? `From ${formatDate(item.startDate)}` : '—'],
    ['Category', item.categoryId?.name ?? '—'],
    ['Cost centre', item.costCentreId?.name ?? '—'],
    ['Paid by', item.paidBy === 'personal' ? 'Out of pocket — reimburse' : 'Company'],
    ...(item.kind === 'recurring' ? [['Repeats', `${FREQ[item.frequency]}${item.interval > 1 ? ` (every ${item.interval})` : ''}`]] : []),
  ];

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{finance ? 'Final approval · Finance' : 'Step 1 · Line manager'}</div>
          <h2 className="mt-2 text-2xl">{item.note || item.categoryId?.name || 'Expense'}</h2>
        </div>
        <div className="text-[32px] font-semibold tracking-[-0.04em] tabular">{formatGBP(item.amount)}</div>
      </div>

      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted2">{k}</dt>
            <dd className="m-0 truncate font-medium">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="flex items-start gap-4">
        {item.receipt?.uploadId ? (
          <ReceiptPreview uploadId={item.receipt.uploadId} />
        ) : (
          item.kind === 'transaction' && <p className="m-0 rounded-xl bg-warn-bg px-3 py-2 text-[13px] text-warn-fg">No receipt attached.</p>
        )}
      </section>

      {item.budgetImpact?.length > 0 && (
        <section className="rounded-2xl bg-soft p-4">
          <h3 className="m-0 mb-2 text-sm font-semibold tracking-normal">Budget impact if approved</h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
            {item.budgetImpact.map((b) => (
              <li key={`${b.name}-${b.period}`} className="flex justify-between gap-3">
                <span className="text-text2">
                  {b.name} · {b.period}
                </span>
                <span className={cn('font-mono', b.after < 0 && 'text-bad-fg')}>
                  {formatGBP(b.remaining)} → {b.after < 0 ? `over by ${formatGBP(-b.after)}` : `${formatGBP(b.after)} left`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="m-0 mb-3 text-sm font-semibold tracking-normal">Timeline</h3>
        <Timeline kind={item.kind} id={item.id} />
      </section>

      {item.needsAccount && (
        <Field label="Pay from (Company-paid only)">
          {(p) => (
            <Select {...p} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Choose an account…</option>
              {(accounts.data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {formatGBP(a.balance)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="Comment" hint="Required to return or reject. Optional when approving." error={error}>
        {(p) => <Textarea {...p} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Please attach the receipt" maxLength={500} />}
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button variant="danger" onClick={() => run('reject')} disabled={action.isPending}>
          Reject
        </Button>
        <Button variant="outline" onClick={() => run('return')} disabled={action.isPending}>
          Return for changes
        </Button>
        <Button variant="lime" className="flex-1" onClick={() => run('approve')} loading={action.isPending && action.variables?.action === 'approve'}>
          {finance ? 'Approve' : 'Approve & send to Finance'}
        </Button>
      </div>
    </Card>
  );
}
