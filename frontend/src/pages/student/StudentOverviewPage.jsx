import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, ClipboardList, Clock, FilePlus2, Wrench } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardHeader } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { StatCard } from "../../components/common/StatCard";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { complaintService } from "../../services/complaintService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function StudentOverviewPage() {
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await complaintService.listMyComplaints({ skip: 0, limit: 100 });
      setComplaints(data || []);
    } catch (err) {
      setError(extractApiError(err, "Failed to load your complaints."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const counts = useMemo(() => {
    const total = complaints.length;
    const pending = complaints.filter((c) => ["Submitted", "Under Review", "Reopened"].includes(c.status)).length;
    const active = complaints.filter((c) => ["Assigned", "In Progress"].includes(c.status)).length;
    const resolved = complaints.filter((c) => c.status === "Resolved").length;
    return { total, pending, active, resolved };
  }, [complaints]);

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
            {row.category} · {row.department_name || "Pending Routing"}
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">Student Overview</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Track your submitted complaints, automated department routing, and resolution progress.
          </p>
        </div>
        <Link to="/student/submit">
          <Button>
            <FilePlus2 className="h-4 w-4" />
            Submit New Complaint
          </Button>
        </Link>
      </div>

      <ErrorBanner message={error} onRetry={loadComplaints} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Submitted" value={loading ? "—" : counts.total} icon={ClipboardList} />
        <StatCard label="Pending / Review" value={loading ? "—" : counts.pending} icon={Clock} />
        <StatCard label="Assigned / In Progress" value={loading ? "—" : counts.active} icon={Wrench} />
        <StatCard label="Resolved" value={loading ? "—" : counts.resolved} icon={CheckCircle2} />
      </div>

      <Card>
        <CardHeader
          title="Recent Complaints"
          subtitle="Click any complaint row to inspect severity reasoning and audit history."
          action={
            <Link to="/student/complaints" className="text-xs font-medium text-enterprise-blue hover:underline">
              View all complaints
            </Link>
          }
        />
        <DataTable
          columns={columns}
          rows={complaints.slice(0, 6)}
          loading={loading}
          emptyTitle="No complaints submitted yet"
          emptyDescription="Submit your first campus complaint to see automated routing and triage details."
          onRowClick={(row) => navigate(`/student/complaints/${row.id}`)}
        />
      </Card>
    </div>
  );
}
