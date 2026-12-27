import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function OperatorDialog({ label, onClose, children, width = '56rem' }: { label: string; onClose: () => void; children: ReactNode; width?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return createPortal(
    <dialog ref={ref} aria-label={label} onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
        else event.stopPropagation();
      }}
      className="operator-dialog fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] max-w-none overflow-hidden rounded-xl border border-slate-700 bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-black/75"
      style={{ width: `min(${width}, calc(100vw - 2rem))` }}>
      <section className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">{children}</section>
    </dialog>, document.body
  );
}
