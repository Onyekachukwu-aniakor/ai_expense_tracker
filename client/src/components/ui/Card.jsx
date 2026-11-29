import { cn } from '@/lib/cn';

export function Card({ as: Tag = 'section', className, children, ...props }) {
  return (
    <Tag className={cn('min-w-0 rounded-3xl bg-card p-6', className)} {...props}>
      {children}
    </Tag>
  );
}

export function CardTitle({ children, action, className }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <h2 className="m-0 text-[17px] font-semibold tracking-[-0.01em]">{children}</h2>
      {action}
    </div>
  );
}

/** Dashed box explaining what will appear here, with an optional action. */
export function EmptyState({ title, children, action, className }) {
  return (
    <div className={cn('grid place-items-center rounded-2xl border-[1.5px] border-dashed border-line p-6 text-center text-sm text-muted', className)}>
      <div className="flex max-w-sm flex-col items-center gap-3">
        {title && <p className="font-medium text-text">{title}</p>}
        {children && <div className="text-pretty">{children}</div>}
        {action}
      </div>
    </div>
  );
}

/** Error state with a retry button. */
export function ErrorState({ error, onRetry }) {
  return (
    <div className="rounded-3xl border border-bad-bg bg-card p-6 text-sm" role="alert">
      <p className="font-medium text-bad-fg">Couldn't load this.</p>
      <p className="mt-1 text-muted">{error?.message ?? 'Something went wrong.'}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 rounded-full bg-soft px-4 py-2 text-[13px] font-medium hover:bg-seg">
          Try again
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-2xl bg-soft', className)} aria-hidden="true" />;
}
