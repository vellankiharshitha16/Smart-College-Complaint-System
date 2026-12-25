import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ShieldAlert } from "lucide-react";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Pagination } from "../../components/common/Pagination";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { staffService } from "../../services/staffService";
import { COMPLAINT_STATUSES, DEFAULT_PAGE_SIZE, SEVERITY_LEVELS } from "../../utils/constants";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function StaffQueuePage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [safetyOnly, setSafetyOnly] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 200);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await staffService.listDepartmentComplaints({
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        needs_human_review: reviewOnly ? true : undefined,
        safety_flagged: safetyOnly ? true : undefined,
        skip: page * DEFAULT_PAGE_SIZE,
        limit: DEFAULT_PAGE_SIZE + 1,
      });
      setHasNext(data.length > DEFAULT_PAGE_SIZE);
      setRows(data.slice(0, DEFAULT_PAGE_SIZE));
    } catch (err) {
      setError(extractApiError(err, "Unable to load department queue."));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, severityFilter, reviewOnly, safetyOnly]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.raw_text.toLowerCase().includes(q) ||
        (r.title && r.title.toLowerCase().includes(q)) ||
        (r.student_name && r.student_name.toLowerCase().includes(q)) ||
        r.category.toLowerCase().includes(q)
    );
  }, [rows, debouncedSearch]);

  const deptLabel = rows[0]?.department_name || "Assigned Department";

  const columns = [
    {
      key: "id",
      header: "ID",
      render: (row) => <span className="font-mono text-xs text-slate-500">#{row.id}</span>,
    },
    {
      key: "raw_text",
      header: "Complaint & Student",
      render: (row) => (
        <div className="max-w-md">
          <div className="flex items-center gap-1.5">
            {row.safety_flagged && (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
            )}
            <p className="truncate font-medium text-enterprise-navy dark:text-white">
              {row.title || row.raw_text}
            </p>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {row.student_name || `Student #${row.student_id}`} · {row.category}
            {row.needs_human_review ? " · Needs Review" : ""}
          </p>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      render: (row) => <SeverityBadge severity={row.severity} safetyFlagged={row.safety_flagged} />,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "assignee",
      header: "Assignee",
      render: (row) => (
        <span className="text-xs text-enterprise-slate dark:text-slate-300">
          {row.active_assignment?.assigned_to_name || "Unassigned"}
        </span>
      ),
    },
    {
      key: "created_at",
      header: "Submitted",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
          Department Complaint Queue
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Scoped to <strong className="text-enterprise-navy dark:text-slate-200">{deptLabel}</strong>. Click any row to triage, self-assign, review, or update status.
        </p>
      </div>

      <ErrorBanner message={error} onRetry={fetchQueue} />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-enterprise-grey p-4 dark:border-enterprise-slate">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search current page..."
              className="w-full rounded-md border border-enterprise-grey bg-white py-1.5 pl-9 pr-3 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(0);
              setStatusFilter(e.target.value);
            }}
            className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="">All Statuses</option>
            {COMPLAINT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => {
              setPage(0);
              setSeverityFilter(e.target.value);
            }}
            className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="">All Severities</option>
            {SEVERITY_LEVELS.map((sev) => (
              <option key={sev} value={sev}>
                {sev}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-enterprise-slate dark:text-slate-300">
            <input
              type="checkbox"
              checked={reviewOnly}
              onChange={(e) => {
                setPage(0);
                setReviewOnly(e.target.checked);
              }}
              className="rounded border-enterprise-grey"
            />
            Needs Review
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-enterprise-slate dark:text-slate-300">
            <input
              type="checkbox"
              checked={safetyOnly}
              onChange={(e) => {
                setPage(0);
                setSafetyOnly(e.target.checked);
              }}
              className="rounded border-enterprise-grey"
            />
            Safety Flagged
          </label>
        </div>

        <DataTable
          columns={columns}
          rows={filteredRows}
          loading={loading}
          emptyTitle="Queue is clear"
          emptyDescription="No complaints match the current department filters."
          onRowClick={(row) => navigate(`/staff/complaints/${row.id}`)}
          rowClassName={(row) =>
            row.safety_flagged ? "border-l-4 border-l-red-600 dark:border-l-red-500" : ""
          }
        />

        <Pagination page={page} hasNext={hasNext} onPageChange={setPage} itemCount={filteredRows.length} />
      </Card>
    </div>
  );
}
