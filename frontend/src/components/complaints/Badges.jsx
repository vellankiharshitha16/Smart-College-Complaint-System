import { ShieldAlert } from "lucide-react";

const SEVERITY_STYLES = {
  Critical:
    "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200",
  High: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800/70 dark:bg-orange-950/40 dark:text-orange-200",
  Medium:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200",
  Low: "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

const STATUS_STYLES = {
  Submitted:
    "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
  "Under Review":
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200",
  Assigned:
    "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200",
  "In Progress":
    "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-200",
  Resolved:
    "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200",
  Rejected:
    "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200",
  Reopened:
    "border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-800/70 dark:bg-purple-950/40 dark:text-purple-200",
};

export function SeverityBadge({ severity, safetyFlagged = false }) {
  const style = SEVERITY_STYLES[severity] || SEVERITY_STYLES.Medium;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${style}`}
    >
      {safetyFlagged && <ShieldAlert className="h-3 w-3" />}
      {severity}
    </span>
  );
}

export function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.Submitted;
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${style}`}>
      {status}
    </span>
  );
}
