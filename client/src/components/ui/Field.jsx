import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

const control =
  'h-11 w-full min-w-0 rounded-xl border bg-card px-3.5 text-sm text-text outline-none transition placeholder:text-muted2 focus:border-ink aria-[invalid=true]:border-bad-fg';

/**
 * Label + control + error/hint. The control is passed a matching id and
 * aria-describedby through a render function: <Field label="Email">{(p) => <Input {...p} />}</Field>
 */
export function Field({ label, error, hint, trailing, className, children }) {
  const id = useId();
  const msgId = `${id}-msg`;
  const props = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? msgId : undefined };
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-text2">
          {label}
        </label>
        {trailing}
      </div>
      {children(props)}
      {(error || hint) && (
        <p id={msgId} className={cn('text-xs', error ? 'text-bad-fg' : 'text-muted2')} role={error ? 'alert' : undefined}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }) {
  return <input className={cn(control, 'border-line', className)} {...props} />;
}

export function Textarea({ className, ...props }) {
  return <textarea className={cn(control, 'h-auto min-h-20 border-line py-2.5', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <div className="relative min-w-0">
      <select className={cn(control, 'appearance-none border-line pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-3.5 -translate-y-1/2 text-muted2" strokeWidth={2.25} />
    </div>
  );
}
