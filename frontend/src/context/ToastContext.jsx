import { createContext, useCallback, useMemo, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export const ToastContext = createContext(null);

let toastSeq = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, message, type = "info", durationMs = 4500 }) => {
      const id = ++toastSeq;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      if (durationMs > 0) {
        setTimeout(() => removeToast(id), durationMs);
      }
      return id;
    },
    [removeToast]
  );

  const value = useMemo(
    () => ({
      addToast,
      removeToast,
      success: (message, title = "Success") => addToast({ title, message, type: "success" }),
      error: (message, title = "Action Failed") => addToast({ title, message, type: "error", durationMs: 6000 }),
      info: (message, title = "Notice") => addToast({ title, message, type: "info" }),
    }),
    [addToast, removeToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0 pointer-events-none"
      >
        {toasts.map((toast) => {
          const styles =
            toast.type === "success"
              ? "border-emerald-300 bg-white text-emerald-950 dark:border-emerald-800 dark:bg-enterprise-navy dark:text-emerald-100"
              : toast.type === "error"
              ? "border-red-300 bg-white text-red-950 dark:border-red-800 dark:bg-enterprise-navy dark:text-red-100"
              : "border-enterprise-grey bg-white text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-navy dark:text-slate-100";

          const Icon =
            toast.type === "success" ? CheckCircle2 : toast.type === "error" ? AlertCircle : Info;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-lg animate-slide-in-right motion-reduce:animate-none ${styles}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1 text-sm">
                <p className="font-semibold">{toast.title}</p>
                {toast.message && <p className="mt-0.5 text-xs opacity-90">{toast.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
