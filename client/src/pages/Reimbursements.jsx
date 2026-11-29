import { useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { useMarkReimbursed, useReimbursements } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Tag } from '@/components/ui/Tag';
import { useWorkspace } from '@/context/WorkspaceContext';
import { formatDate, formatGBP, initials, splitGBP } from '@/lib/format';

const TABS = [
  { value: 'outstanding', label: 'To reimburse' },
  { value: 'reimbursed', label: 'Reimbursed' },
  { value: 'all', label: 'All' },
];

/** Approved out-of-pocket company expenses (scope §6.3). Paying people happens outside the app. */
export default function Reimbursements() {
  const { workspace, isCompany, managesMoney } = useWorkspace();
  const [status, setStatus] = useState('outstanding');
  const { data, isPending, error, refetch } = useReimbursements(status);
  const mark = useMarkReimbursed();

  if (!isCompany) {
    return (
      <>
        <PageHeader eyebrow={workspace?.name} title="Reimbursements" />
        <Card>
          <EmptyState title="Reimbursements are for company workspaces">When someone pays for a company expense themselves, it shows here until Finance marks it paid back.</EmptyState>
        </Card>
      </>
    );
  }

  const setReimbursed = (ids, reimbursed, label) =>
    mark.mutate({ ids, reimbursed }, { onSuccess: (r) => toast.success(reimbursed ? `${formatGBP(r.total)} marked reimbursed${label ? ` for ${label}` : ''}` : 'Marked as not reimbursed') });

  const outstandingIds = (data?.groups ?? []).flatMap((g) => g.items.filter((i) => !i.reimbursedAt).map((i) => i.id));
  const total = splitGBP(data?.totals.outstanding ?? 0);

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title={managesMoney ? 'Reimbursements' : 'My reimbursements'}>
        <Segmented label="Show" options={TABS} value={status} onChange={setStatus} />
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Skeleton className="h-80 rounded-3xl" />
      ) : (
        <>
          <section className="flex flex-wrap items-end justify-between gap-6 rounded-3xl bg-panel p-7 text-white">
            <div>
              <div className="text-sm text-panel-muted">{managesMoney ? 'Owed to team members' : 'Owed to you'}</div>
              <div className="mt-2 text-[clamp(36px,5vw,52px)] leading-none font-semibold tracking-[-0.045em] tabular">
                {total.whole}
                <span className="text-panel-muted">{total.pence}</span>
              </div>
              <div className="mt-3 text-[13px] text-panel-muted">
                {data.totals.people > 0 ? `${data.totals.people} ${data.totals.people === 1 ? 'person' : 'people'} · ` : ''}
                {formatGBP(data.totals.reimbursed)} already reimbursed{status === 'outstanding' ? '' : ' in this view'}
              </div>
            </div>
            {managesMoney && status !== 'reimbursed' && outstandingIds.length > 0 && (
              <Button variant="lime" onClick={() => setReimbursed(outstandingIds, true, 'everyone')} loading={mark.isPending}>
                <Check className="size-4" strokeWidth={2.5} />
                Mark all {outstandingIds.length} reimbursed
              </Button>
            )}
          </section>

          {data.groups.length === 0 ? (
            <Card>
              <EmptyState title={status === 'outstanding' ? 'Nobody is owed anything' : 'Nothing here yet'}>
                Expenses paid personally ("reimburse me") appear here once Finance approves them.
              </EmptyState>
            </Card>
          ) : (
            data.groups.map((g) => (
              <Card key={g.user?.id ?? 'unknown'} className="px-5">
                <div className="flex flex-wrap items-center gap-3 px-1 pb-2">
                  <span className="grid size-10 place-items-center rounded-full bg-seg text-xs font-semibold">{initials(...(g.user?.name ?? '?').split(' '))}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="m-0 text-[15px] font-semibold tracking-normal">{g.user?.name ?? 'Former member'}</h2>
                    <div className="text-xs text-muted2">
                      {g.count} {g.count === 1 ? 'claim' : 'claims'}
                      {g.reimbursed > 0 && ` · ${formatGBP(g.reimbursed)} reimbursed`}
                    </div>
                  </div>
                  <span className="font-mono text-lg font-medium">{formatGBP(g.outstanding)}</span>
                  {managesMoney && g.outstanding > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setReimbursed(g.items.filter((i) => !i.reimbursedAt).map((i) => i.id), true, g.user?.name)} disabled={mark.isPending}>
                      Mark reimbursed
                    </Button>
                  )}
                </div>
                <ul className="m-0 list-none p-0">
                  {g.items.map((i) => (
                    <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-line px-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto]">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{i.note || i.categoryId?.name || 'Expense'}</div>
                        <div className="mt-0.5 text-xs text-muted2">
                          {formatDate(i.date)} · approved {i.approvedAt ? formatDate(i.approvedAt) : ''}
                        </div>
                      </div>
                      <div className="hidden text-[13px] text-muted sm:block">{i.categoryId?.name}</div>
                      <span className="font-mono text-sm">{formatGBP(i.amount)}</span>
                      <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
                        {i.reimbursedAt ? (
                          <>
                            <Tag tone="ok">Paid {formatDate(i.reimbursedAt)}</Tag>
                            {managesMoney && (
                              <button type="button" className="text-xs text-muted underline hover:text-text" onClick={() => setReimbursed([i.id], false)}>
                                Undo
                              </button>
                            )}
                          </>
                        ) : managesMoney ? (
                          <Button size="sm" variant="ghost" onClick={() => setReimbursed([i.id], true)} disabled={mark.isPending}>
                            Mark paid
                          </Button>
                        ) : (
                          <Tag tone="warn">Waiting</Tag>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
    </>
  );
}
