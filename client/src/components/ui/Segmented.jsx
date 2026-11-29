import { cn } from '@/lib/cn';

/** Pill segmented control: options = [{ value, label }]. */
export function Segmented({ options, value, onChange, label, className, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded-full bg-seg p-1 text-[13px] font-medium', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex-1 rounded-full whitespace-nowrap transition',
              size === 'lg' ? 'px-3 py-2.5' : 'px-3.5 py-[7px]',
              on ? 'bg-card text-text shadow-[0_1px_2px_rgba(14,15,12,.08)]' : 'text-muted hover:text-text',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
