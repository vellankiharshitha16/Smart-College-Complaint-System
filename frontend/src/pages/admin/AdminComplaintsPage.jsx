import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ShieldAlert } from "lucide-react";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Pagination } from "../../components/common/Pagination";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { adminService } from "../../services/adminService";
import { CATEGORIES, COMPLAINT_STATUSES, DEFAULT_PAGE_SIZE, SEVERITY_LEVELS } from "../../utils/constants";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminComplaintsPage() {
  const navigate = useNavigate();
  const [departments, setDepartments] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [safetyOnly, setSafetyOnly] = useState(false);
  const [dupOnly, setDupOnly] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 200);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    adminService
      .listDepartments()
      .then((d) => setDepartments(d || []))
      .catch(() => {});
  }, []);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.listComplaints({
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        category: categoryFilter || undefined,
        department_id: deptFilter ? Number(deptFilter) : undefined,
        needs_human_review: reviewOnly ? true : undefined,
        safety_flagged: safetyOnly ? true : undefined,
        possible_duplicate: dupOnly ? true : undefined,
        skip: page * DEFAULT_PAGE_SIZE,
        limit: DEFAULT_PAGE_SIZE + 1,
      });
      setHasNext(data.length > DEFAULT_PAGE_SIZE);
      setRows(data.slice(0, DEFAULT_PAGE_SIZE));
    } catch (err) {
      setError(extractApiError(err, "Unable to load global complaints."));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, severityFilter, categoryFilter, deptFilter, reviewOnly, safetyOnly, dupOnly]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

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
        <div className="max-w-sm">
          <div className="flex items-center gap-1.5">
            {row.safety_flagged && <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600" />}
            <p className="truncate font-medium text-enterprise-navy dark:text-white">
              {row.title || row.raw_text}
            </p>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {row.student_name || `Student #${row.student_id}`} · {row.category}
            {row.possible_duplicate ? " · Possible Duplicate" : ""}
          </p>
        </div>
      ),
    },
    {
      key: "department_name",
      header: "Department",
      render: (row) => (
        <span className="text-xs text-enterprise-slate dark:text-slate-300">
          {row.department_name || "Unassigned"}
        </span>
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
          All Campus Complaints
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Cross-department view with severity, duplicate, human-review, and rerouting controls.
        </p>
      </div>

      <ErrorBanner message={error} onRetry={loadComplaints} />

      <Card>
        <div className="space-y-3 border-b border-enterprise-grey p-4 dark:border-enterprise-slate">
          <div className="flex flex-wrap items-center gap-3">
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
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => {
                setPage(0);
                setStatusFilter(e.target.value);
              }}
              className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="">All Statuses</option>
              {COMPLAINT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter severity"
              value={severityFilter}
              onChange={(e) => {
                setPage(0);
                setSeverityFilter(e.target.value);
              }}
              className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="">All Severities</option>
              {SEVERITY_LEVELS.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter category"
              value={categoryFilter}
              onChange={(e) => {
                setPage(0);
                setCategoryFilter(e.target.value);
              }}
              className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter department"
              value={deptFilter}
              onChange={(e) => {
                setPage(0);
                setDeptFilter(e.target.value);
              }}
              className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-enterprise-slate dark:text-slate-300">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={reviewOnly}
                onChange={(e) => {
                  setPage(0);
                  setReviewOnly(e.target.checked);
                }}
              />
              Needs Human Review
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={safetyOnly}
                onChange={(e) => {
                  setPage(0);
                  setSafetyOnly(e.target.checked);
                }}
              />
              Safety Flagged
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={dupOnly}
                onChange={(e) => {
                  setPage(0);
                  setDupOnly(e.target.checked);
                }}
              />
              Possible Duplicate
            </label>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredRows}
          loading={loading}
          emptyTitle="No complaints found"
          emptyDescription="Adjust filters to view complaints."
          onRowClick={(row) => navigate(`/admin/complaints/${row.id}`)}
          rowClassName={(row) =>
            row.safety_flagged ? "border-l-4 border-l-red-600 dark:border-l-red-500" : ""
          }
        />

        <Pagination page={page} hasNext={hasNext} onPageChange={setPage} itemCount={filteredRows.length} />
      </Card>
    </div>
  );
}
