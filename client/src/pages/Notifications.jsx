import { useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useMarkNotificationsRead, useNotifications } from '@/api/workspace';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { formatShortDateTime } from '@/lib/format';

const DOT = { budget_exceeded: 'bg-hot', income_exceeded: 'bg-hot', budget_warning: 'bg-[#ffb547]', income_warning: 'bg-[#ffb547]' };
const KIND = {
  budget_exceeded: 'Budget alert',
  budget_warning: 'Budget alert',
  income_exceeded: 'Income alert',
  income_warning: 'Income alert',
};

export default function Notifications() {
  const { workspace } = useWorkspace();
  const [filter, setFilter] = useState('all');
  const { data, isPending, error, refetch } = useNotifications(filter === 'unread' ? { unread: true, limit: 100 } : { limit: 100 });
  const markRead = useMarkNotificationsRead();
  const items = data?.notifications ?? [];
  const unread = data?.unreadCount ?? 0;

  return (
    <>
      <PageHeader eyebrow={workspace?.name} title="Notifications">
        <Segmented
          label="Show"
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: `Unread${unread ? ` · ${unread}` : ''}` },
          ]}
          value={filter}
          onChange={setFilter}
        />
        <Button
          variant="outline"
          disabled={!unread}
          loading={markRead.isPending}
          onClick={() => markRead.mutate({ all: true }, { onSuccess: () => toast.success('All caught up') })}
        >
          <CheckCheck className="size-4" />
          Mark all read
        </Button>
      </PageHeader>

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isPending ? (
        <Skeleton className="h-64 rounded-3xl" />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title={filter === 'unread' ? 'Nothing unread' : 'Nothing here yet'}>
            Budget and income alerts appear here as they happen — at 80% and 100% of a budget, and when spending reaches 90% of income.
          </EmptyState>
        </Card>
      ) : (
        <Card className="px-5 py-2">
          <ul className="m-0 list-none p-0">
            {items.map((n, i) => (
              <li key={n.id} className={cn('flex items-start gap-3.5 py-4', i > 0 && 'border-t border-line')}>
                <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', DOT[n.type] ?? 'bg-lime')} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className={cn('text-sm', !n.readAt && 'font-semibold')}>{n.title}</div>
                  {n.body && <div className="mt-0.5 text-[13px] text-muted">{n.body}</div>}
                  <div className="mt-1 text-xs text-muted2">
                    {formatShortDateTime(n.createdAt)}
                    {KIND[n.type] && ` · ${KIND[n.type]}`}
                  </div>
                </div>
                {!n.readAt && (
                  <button
                    type="button"
                    onClick={() => markRead.mutate({ ids: [n.id] })}
                    className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted hover:bg-soft hover:text-text"
                  >
                    <span className="size-2 rounded-full bg-alarm" aria-hidden="true" />
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
