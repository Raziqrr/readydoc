import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { WORKSPACE_COPY } from '../copy/workspace';

interface MobilePagesSheetProps {
  open: boolean;
  pageCount: number;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Native <dialog> bottom sheet hosting the single PageStrip instance on < lg viewports.
 * Provides built-in Escape handling, focus trapping, backdrop, and background `inert`.
 */
export function MobilePagesSheet({
  open,
  pageCount,
  onClose,
  children,
}: MobilePagesSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      document.body.style.overflow = 'hidden';
    } else {
      if (dialog.open) {
        dialog.close();
      }
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label={WORKSPACE_COPY.pages.count(pageCount)}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 z-40 m-0 mt-auto h-auto max-h-[82dvh] w-full max-w-none bg-transparent p-0 text-slate-900 lg:hidden"
    >
      <div className="flex max-h-[82dvh] flex-col rounded-t-2xl border-t-[1.5px] border-x-[1.5px] border-slate-900 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(15,23,42,0.18)] overscroll-contain">
        <div className="flex shrink-0 items-center justify-between border-b border-[#dcebfa] px-4 py-2.5">
          <h2 className="font-display text-sm font-bold text-slate-950">
            {WORKSPACE_COPY.pages.count(pageCount)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={WORKSPACE_COPY.pages.close}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] text-slate-700 hover:bg-[#e4efff] hover:text-slate-950"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-3">
          {children}
        </div>
      </div>
    </dialog>
  );
}
