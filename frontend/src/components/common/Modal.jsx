import { useEffect } from "react";
import { X } from "lucide-react";

export function Modal({ open, onClose, title, subtitle, children, footer, maxWidth = "max-w-lg" }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-lg border border-enterprise-grey bg-white shadow-xl animate-fade-in-up dark:border-enterprise-slate dark:bg-enterprise-navy`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-enterprise-grey px-5 py-4 dark:border-enterprise-slate">
          <div>
            <h3 id="modal-title" className="text-base font-semibold text-enterprise-navy dark:text-white">
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-enterprise-grey px-5 py-3.5 dark:border-enterprise-slate">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
