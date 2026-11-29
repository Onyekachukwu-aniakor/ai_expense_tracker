import { useTimeline } from '@/api/workspace';
import { cn } from '@/lib/cn';
import { formatShortDateTime } from '@/lib/format';
import { Skeleton } from './ui/Card';

const ACTION = {
  submit: 'Submitted',
  approve: 'Approved',
  return: 'Returned for changes',
  reject: 'Rejected',
  withdraw: 'Withdrawn to draft',
  auto_approve: 'Approved automatically',
};
const STEP = { manager: 'line manager', finance: 'Finance' };
const DOT = { approve: 'bg-ink', auto_approve: 'bg-ink', submit: 'bg-lime', return: 'bg-hot', reject: 'bg-bad-fg', withdraw: 'bg-line2' };

const WAITING = { pending_manager: 'Waiting for the line manager', pending_finance: 'Waiting for Finance' };

/** Approval history (scope §6.8): who did what, when, with their comment. */
export function Timeline({ kind = 'transaction', id }) {
  const { data, isPending } = useTimeline(kind, id);
  if (isPending) return <Skeleton className="h-24" />;
  const rows = data?.timeline ?? [];
  if (!rows.length) return <p className="text-[13px] text-muted">Not submitted yet.</p>;
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {rows.map((r, i) => (
        <li key={r.id} className="relative flex gap-3 pb-4 last:pb-0">
          {(i < rows.length - 1 || WAITING[data.status]) && <span className="absolute top-3 bottom-0 left-[5px] w-px bg-line" aria-hidden="true" />}
          <span className={cn('relative mt-1 size-[11px] shrink-0 rounded-full', DOT[r.action] ?? 'bg-line2')} aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <div className="font-medium">
              {ACTION[r.action] ?? r.action}
              {r.step && r.action !== 'submit' && r.action !== 'withdraw' && <span className="font-normal text-muted"> · {STEP[r.step]}</span>}
            </div>
            <div className="text-xs text-muted2">
              {r.actor?.name ?? 'Someone'} · {formatShortDateTime(r.createdAt)}
            </div>
            {r.comment && <p className="mt-1 rounded-xl bg-soft px-3 py-2 text-[13px] text-text2">“{r.comment}”</p>}
          </div>
        </li>
      ))}
      {WAITING[data.status] && (
        <li className="flex gap-3">
          <span className="mt-1 size-[11px] shrink-0 animate-pulse rounded-full border-2 border-lime" aria-hidden="true" />
          <div className="text-sm text-muted">{WAITING[data.status]}</div>
        </li>
      )}
    </ol>
  );
}
