/** Eyebrow + big title on the left, actions on the right (wraps on small screens). */
export function PageHeader({ eyebrow, title, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pt-2 pb-1">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="mt-2 text-[clamp(28px,4.2vw,40px)] leading-[1.05]">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
