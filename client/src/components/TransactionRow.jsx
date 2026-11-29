import { cn } from '@/lib/cn';
import { formatDate, formatSigned } from '@/lib/format';
import { Paperclip } from 'lucide-react';
import { Tag } from './ui/Tag';

export const STATUS = {
  draft: ['Draft', 'neutral'],
  pending_manager: ['With manager', 'info'],
  pending_finance: ['With Finance', 'warn'],
  returned: ['Returned', 'bad'],
  rejected: ['Rejected', 'bad'],
};

export function transactionTitle(tx) {
  if (tx.note) return tx.note;
  if (tx.type === 'transfer') return `${tx.accountId?.name ?? 'Account'} → ${tx.toAccountId?.name ?? 'Account'}`;
  return tx.categoryId?.name ?? (tx.type === 'income' ? 'Income' : 'Expense');
}

/** One transaction line from the design: initial tile, name + meta, amount + tag. */
export function TransactionRow({ tx, onClick, showDate = true, showPerson = false }) {
  const title = transactionTitle(tx);
  const color = tx.categoryId?.color;
  const status = STATUS[tx.status];
  const person = showPerson && tx.createdBy?.firstName ? `${tx.createdBy.firstName} ${tx.createdBy.lastName ?? ''}`.trim() : null;
  const paid = tx.paidBy === 'personal' ? (tx.status === 'approved' ? (tx.reimbursedAt ? 'Reimbursed' : 'To reimburse') : 'Out of pocket') : null;
  const meta = [showDate && formatDate(tx.date), person, paid ?? (tx.type === 'transfer' ? 'Transfer' : tx.accountId?.name)].filter(Boolean).join(' · ');
  const tag = tx.reversalOf
    ? ['Reversal', 'info']
    : status
      ? status
      : [tx.type === 'transfer' ? 'Transfer' : (tx.categoryId?.name ?? 'Uncategorised'), tx.type === 'income' ? 'ok' : 'neutral'];

  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 border-t border-line py-3 text-left',
        onClick && 'rounded-xl transition hover:bg-soft/60',
      )}
    >
      <span
        className="grid size-10 place-items-center rounded-xl bg-soft text-sm font-semibold"
        style={color ? { backgroundColor: `color-mix(in srgb, ${color} 18%, var(--card))` } : undefined}
        aria-hidden="true"
      >
        {title[0]?.toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 truncate text-sm font-medium">
          <span className="truncate">{title}</span>
          {tx.receipt?.uploadId && <Paperclip className="size-3.5 shrink-0 text-muted2" aria-label="Has a receipt" />}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted2">{meta}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={cn('font-mono text-sm font-medium tabular', (tx.type === 'income' || tx.amount < 0) && 'text-gain')}>{formatSigned(tx)}</span>
        <Tag tone={tag[1]}>{tag[0]}</Tag>
      </span>
    </Comp>
  );
}
