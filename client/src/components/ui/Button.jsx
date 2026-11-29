import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

const VARIANTS = {
  primary: 'bg-panel text-white hover:opacity-90',
  lime: 'bg-lime text-[#0e0f0c] font-semibold hover:brightness-95',
  outline: 'border border-line bg-card text-text hover:bg-soft',
  ghost: 'hover:bg-soft',
  danger: 'bg-bad-bg text-bad-fg hover:brightness-95',
  onPanel: 'border border-[#3a3c35] text-white hover:bg-white/5',
};

const SIZES = {
  sm: 'h-9 px-3.5 text-[13px]',
  md: 'h-11 px-[18px] text-sm',
  lg: 'h-12 px-6 text-[15px]',
  icon: 'size-11 justify-center',
};

/** Pill button from the design. Pass `to` for a router link, `href` for a plain link (downloads), `loading` for a spinner. */
export function Button({ variant = 'primary', size = 'md', loading = false, className, children, to, href, disabled, ...props }) {
  const classes = cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }
  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  );
}
