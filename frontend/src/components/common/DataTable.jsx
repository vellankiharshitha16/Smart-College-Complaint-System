import { EmptyState } from "./EmptyState";
import { TableSkeleton } from "./Skeleton";

export function DataTable({
  columns,
  rows,
  loading = false,
  emptyTitle = "No records found",
  emptyDescription = "There are no matching items to display.",
  onRowClick,
  rowClassName,
  keyField = "id",
}) {
  if (loading) {
    return <TableSkeleton rows={5} columns={Math.max(columns.length, 4)} />;
  }

  if (!rows || rows.length === 0) {
    return (
      <div className="p-4">
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-enterprise-grey bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-enterprise-slate dark:bg-enterprise-graphite/60 dark:text-slate-400">
            {columns.map((col) => (
              <th key={col.key} className={`whitespace-nowrap px-4 py-3 ${col.headerClassName || ""}`}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-enterprise-grey dark:divide-enterprise-slate">
          {rows.map((row, idx) => {
            const extraClass = typeof rowClassName === "function" ? rowClassName(row) : "";
            return (
              <tr
                key={row[keyField] ?? idx}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`transition-colors duration-150 ${
                  onRowClick
                    ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    : ""
                } ${extraClass}`}
              >
                {columns.map((col) => (
                  <td key={col.key} className={`px-4 py-3 align-top ${col.cellClassName || ""}`}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
