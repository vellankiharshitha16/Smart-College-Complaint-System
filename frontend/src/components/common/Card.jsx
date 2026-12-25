export function Card({ children, className = "", hoverable = false }) {
  return (
    <div
      className={`rounded-lg border border-enterprise-grey bg-white shadow-sm dark:border-enterprise-slate dark:bg-enterprise-navy ${
        hoverable ? "transition-shadow duration-150 hover:shadow-md" : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, className = "" }) {
  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-3 border-b border-enterprise-grey px-5 py-4 dark:border-enterprise-slate ${className}`}
    >
      <div>
        <h2 className="text-sm font-semibold text-enterprise-navy dark:text-slate-100">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ children, className = "" }) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}
