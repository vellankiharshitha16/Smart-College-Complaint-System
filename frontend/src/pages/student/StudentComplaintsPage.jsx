import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FilePlus2, Search } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Pagination } from "../../components/common/Pagination";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { complaintService } from "../../services/complaintService";
import { COMPLAINT_STATUSES, DEFAULT_PAGE_SIZE } from "../../utils/constants";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function StudentComplaintsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 200);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await complaintService.listMyComplaints({
        status: statusFilter || undefined,
        skip: page * DEFAULT_PAGE_SIZE,
        limit: DEFAULT_PAGE_SIZE + 1,
      });
      setHasNext(data.length > DEFAULT_PAGE_SIZE);
      setRows(data.slice(0, DEFAULT_PAGE_SIZE));
    } catch (err) {
      setError(extractApiError(err, "Failed to load complaints."));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.raw_text.toLowerCase().includes(q) ||
        (r.title && r.title.toLowerCase().includes(q)) ||
        r.category.toLowerCase().includes(q) ||
        (r.department_name && r.department_name.toLowerCase().includes(q))
    );
  }, [rows, debouncedSearch]);

  const columns = [
    {
      key: "id",
      header: "ID",
      render: (row) => <span className="font-mono text-xs text-slate-500">#{row.id}</span>,
    },
    {
      key: "raw_text",
      header: "Complaint",
      render: (row) => (
        <div className="max-w-md">
          <p className="truncate font-medium text-enterprise-navy dark:text-white">
            {row.title || row.raw_text}
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {row.location ? `${row.location} · ` : ""}
            {row.raw_text}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category / Dept",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-enterprise-navy dark:text-slate-100">{row.category}</p>
          <p className="text-slate-500 dark:text-slate-400">{row.department_name || "Unassigned"}</p>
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
      key: "created_at",
      header: "Created",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">My Complaints</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            View status updates, department routing, and resolution notes for your submissions.
          </p>
        </div>
        <Link to="/student/submit">
          <Button>
            <FilePlus2 className="h-4 w-4" />
            New Complaint
          </Button>
        </Link>
      </div>

      <ErrorBanner message={error} onRetry={fetchComplaints} />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-enterprise-grey p-4 dark:border-enterprise-slate">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search on current page..."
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
        </div>

        <DataTable
          columns={columns}
          rows={filteredRows}
          loading={loading}
          emptyTitle="No matching complaints"
          emptyDescription="Try clearing your status filter or submit a new complaint."
          onRowClick={(row) => navigate(`/student/complaints/${row.id}`)}
        />

        <Pagination page={page} hasNext={hasNext} onPageChange={setPage} itemCount={filteredRows.length} />
      </Card>
    </div>
  );
}
