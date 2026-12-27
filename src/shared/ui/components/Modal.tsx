import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({ open, title, onClose, children, footer }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previousFocus =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="msc-modal-backdrop fixed inset-0 z-50 grid place-items-center bg-[#201418]/60 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="msc-modal-panel relative max-h-[90vh] w-[min(640px,100%)] overflow-auto rounded-[6px] bg-modal p-6 shadow-[var(--shadow-hover)] focus-visible:outline-2 focus-visible:outline-wine"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
          <h2 id={titleId} className="font-display text-2xl font-semibold text-wine">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-wine hover:bg-cream focus-visible:outline-2 focus-visible:outline-wine"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">{children}</div>

        {footer ? (
          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
