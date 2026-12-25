import { Clock } from "lucide-react";
import { Card, CardBody, CardHeader } from "../common/Card";
import { EmptyState } from "../common/EmptyState";
import { formatDateTime } from "../../utils/formatters";

export function HistoryTimeline({ history = [] }) {
  return (
    <Card>
      <CardHeader title="Complaint Audit Timeline" subtitle="Immutable log of status, routing, and review events" />
      <CardBody>
        {history.length === 0 ? (
          <EmptyState icon={Clock} title="No history entries" description="Timeline updates will appear here." />
        ) : (
          <ol className="relative space-y-4 border-l border-enterprise-grey pl-5 dark:border-enterprise-slate">
            {history.map((entry) => (
              <li key={entry.id} className="relative">
                <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-enterprise-blue dark:border-enterprise-navy" />
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold capitalize text-enterprise-navy dark:text-white">
                    {entry.action.replaceAll("_", " ")}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatDateTime(entry.created_at)}
                  </span>
                </div>
                {entry.field_name && (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-mono">{entry.field_name}</span>:{" "}
                    {entry.old_value ? `${entry.old_value} → ` : ""}
                    <span className="font-medium">{entry.new_value}</span>
                  </p>
                )}
                {entry.note && (
                  <p className="mt-1 rounded bg-enterprise-offwhite px-2.5 py-1.5 text-xs text-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-300">
                    {entry.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
