import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Graphics.jsx';

// Close on Escape. The latest handler is kept in a ref so the listener is
// attached once per mount.
export function useEscape(onEscape) {
  const ref = useRef(onEscape);
  ref.current = onEscape;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') ref.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

// Bottom sheet on phones, centred dialog from 640 px. Rendered into <body> so
// it covers the navigation from wherever it is opened.
export function Sheet({ title, onClose, children }) {
  useEscape(onClose);
  const dialogRef = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-scrim overlay-enter"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        data-sheet
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="outline-none bg-gray-800 text-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md sm:mx-4 max-h-[85vh] flex flex-col overflow-hidden sheet-enter"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="pl-5 pr-3 pt-4 pb-1 flex items-center justify-between gap-3">
          <h2 className="heading text-2xl min-w-0">{title}</h2>
          <button onClick={onClose} className="icon-btn" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="px-5 pb-5 pt-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Switch({ on }) {
  return (
    <span
      className={`w-[50px] h-[30px] rounded-full p-[3px] flex flex-shrink-0 transition-colors ${on ? 'bg-brand-orange' : 'bg-gray-600'}`}
      aria-hidden="true"
    >
      <span className={`w-6 h-6 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
    </span>
  );
}
