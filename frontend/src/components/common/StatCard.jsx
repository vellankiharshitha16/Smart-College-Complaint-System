import { Card } from "./Card";

export function StatCard({ label, value, helper, delta, icon: Icon }) {
  const deltaPositive = typeof delta === "number" && delta > 0;
  const deltaNegative = typeof delta === "number" && delta < 0;

  return (
    <Card hoverable className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-enterprise-navy dark:text-white">
            {value}
          </p>
        </div>
        {Icon && (
          <div className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-2 text-enterprise-blue dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-300">
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>
      {(helper || typeof delta === "number") && (
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {typeof delta === "number" && (
            <span
              className={`font-medium ${
                deltaPositive
                  ? "text-amber-700 dark:text-amber-300"
                  : deltaNegative
                  ? "text-emerald-700 dark:text-emerald-300"
                  : ""
              }`}
            >
              {delta > 0 ? `+${delta}` : delta} vs prev
            </span>
          )}
          {helper && <span>{helper}</span>}
        </div>
      )}
    </Card>
  );
}
