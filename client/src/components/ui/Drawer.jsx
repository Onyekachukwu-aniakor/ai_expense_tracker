import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Right-hand sheet from the design (full width on phones). Closes on Escape and on
 * the backdrop, moves focus inside when opened and back to the trigger when closed.
 */
export function Drawer({ open, onClose, title, children }) {
  const titleId = useId();
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Runs only when the drawer opens or closes (not on every parent render).
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = panel.current?.querySelector('input, select, textarea, button:not([data-close])');
    (first ?? panel.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-40 bg-[rgba(20,21,40,.38)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="fixed top-3 right-3 bottom-3 z-50 flex w-[min(440px,calc(100vw-24px))] flex-col overflow-auto rounded-3xl bg-card text-text shadow-[0_30px_80px_rgba(20,21,40,.3)] outline-none"
      >
        <div className="flex items-center justify-between px-6 pt-[22px] pb-2">
          <h2 id={titleId} className="m-0 text-[17px] font-semibold tracking-[-0.01em]">
            {title}
          </h2>
          <button type="button" data-close onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-soft hover:bg-seg">
            <X className="size-4" strokeWidth={2.25} />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-4 px-6 pt-2 pb-6">{children}</div>
      </div>
    </>,
    document.body,
  );
}
