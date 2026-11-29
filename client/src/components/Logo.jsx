import { cn } from '@/lib/cn';

/** Expense_Tracker mark: lime square with an ink dot (or the reverse on the rail). */
export function LogoMark({ variant = 'lime', className }) {
  const lime = variant === 'lime';
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center rounded-[10px]', lime ? 'bg-lime' : 'bg-panel', className)} aria-hidden="true">
      <span className={cn('size-3.5 rounded-full', lime ? 'bg-[#0e0f0c]' : 'bg-lime')} />
    </span>
  );
}

export function Logo({ className }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="text-lg font-semibold tracking-[-0.02em]">Expense_Tracker</span>
    </span>
  );
}
