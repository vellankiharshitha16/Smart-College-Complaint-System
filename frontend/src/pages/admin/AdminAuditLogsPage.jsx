import { useCallback, useEffect, useState } from "react";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { adminService } from "../../services/adminService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState("");
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.listAuditLogs(actionFilter || undefined, 100);
      setLogs(data || []);
    } catch (err) {
      setError(extractApiError(err, "Unable to load audit logs."));
    } finally {
      setLoading(false);
    }
  }, [actionFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns = [
    {
      key: "created_at",
      header: "Timestamp",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (row) => (
        <span className="font-mono text-xs font-medium text-enterprise-navy dark:text-slate-100">
          {row.action}
        </span>
      ),
    },
    {
      key: "actor_user_id",
      header: "Actor / Target",
      render: (row) => (
        <span className="text-xs">
          Actor #{row.actor_user_id ?? "System"} → User #{row.target_user_id ?? "—"}
        </span>
      ),
    },
    {
      key: "change",
      header: "Transition",
      render: (row) => (
        <span className="text-xs">
          {row.old_value ? `${row.old_value} → ` : ""}
          {row.new_value || "—"}
        </span>
      ),
    },
    {
      key: "note",
      header: "Note",
      render: (row) => <span className="text-xs text-slate-600 dark:text-slate-300">{row.note || "—"}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
            Security & Approval Audit Logs
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Immutable administrative audit log for staff requests, approvals, rejections, and role changes.
          </p>
        </div>

        <select
          aria-label="Filter audit logs by action"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
        >
          <option value="">All Actions</option>
          <option value="staff_registration_requested">staff_registration_requested</option>
          <option value="staff_request_approved">staff_request_approved</option>
          <option value="staff_request_rejected">staff_request_rejected</option>
          <option value="admin_user_created">admin_user_created</option>
          <option value="user_role_updated">user_role_updated</option>
        </select>
      </div>

      <ErrorBanner message={error} onRetry={loadLogs} />

      <Card>
        <DataTable columns={columns} rows={logs} loading={loading} emptyTitle="No audit logs" />
      </Card>
    </div>
  );
}
