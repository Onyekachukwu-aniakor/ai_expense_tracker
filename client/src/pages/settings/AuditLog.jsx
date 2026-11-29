import { useState } from 'react';
import { useAuditLog } from '@/api/workspace';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { formatShortDateTime, formatDate } from '@/lib/format';

const ENTITIES = [
  ['', 'Everything'],
  ['transaction', 'Transactions & approvals'],
  ['member', 'Members'],
  ['invite', 'Invites'],
  ['budget', 'Budgets'],
  ['account', 'Accounts'],
  ['category', 'Categories'],
  ['costCentre', 'Cost centres'],
  ['recurring', 'Recurring'],
  ['workspace', 'Workspace settings & ownership'],
];

const TONE = { delete: 'bad', reverse: 'warn', reject: 'bad', remove: 'bad', return: 'warn', approve: 'ok', create: 'info', accept: 'ok' };
const toneOf = (action) => TONE[action.split('.').pop().split('_')[0]] ?? 'neutral';

/** Company audit log (scope §14): who changed what, newest first. Owner, Admin, Auditor. */
export function AuditLogTab() {
  const [entity, setEntity] = useState('');
  const [open, setOpen] = useState(null);
  const { data, isPending, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useAuditLog(entity || undefined);
  const entries = data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <Card className="px-5">
      <CardTitle
        className="px-1 pb-3"
        action={
          <div className="w-60">
            <Select aria-label="Filter the audit log" value={entity} onChange={(e) => setEntity(e.target.value)} className="h-9 rounded-full">
              {ENTITIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
        }
      >
        Audit log
      </CardTitle>
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Skeleton className="h-60" />
      ) : entries.length === 0 ? (
        <EmptyState className="mb-4">Nothing recorded yet. Changes to money, members and settings will appear here.</EmptyState>
      ) : (
        <ol className="m-0 list-none p-0">
          {entries.map((e) => (
            <li key={e.id} className="border-t border-line px-1 py-3">
              <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                <Tag tone={toneOf(e.action)} className="mt-0.5 shrink-0">
                  {e.action.split('.').pop().replace('_', ' ')}
                </Tag>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{e.summary}</span>
                  <span className="mt-0.5 block text-xs text-muted2">
                    {e.user?.name ?? 'Someone'} · {formatShortDateTime(e.createdAt)} {new Date(e.createdAt).getFullYear() !== new Date().getFullYear() && `· ${formatDate(e.createdAt)}`}
                  </span>
                </span>
              </button>
              {open === e.id && (e.before || e.after) && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {['before', 'after'].map((k) =>
                    e[k] ? (
                      <pre key={k} className="m-0 overflow-x-auto rounded-xl bg-soft p-3 font-mono text-[11px] text-text2">
                        <span className="text-muted2 uppercase">{k}</span>
                        {'\n'}
                        {JSON.stringify(e[k], null, 2)}
                      </pre>
                    ) : null,
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {hasNextPage && (
        <div className="flex justify-center py-3">
          <Button variant="outline" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>
            Load older
          </Button>
        </div>
      )}
    </Card>
  );
}
