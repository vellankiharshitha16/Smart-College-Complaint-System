import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Modal } from "../../components/common/Modal";
import { Skeleton } from "../../components/common/Skeleton";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { AnalysisPanel } from "../../components/complaints/AnalysisPanel";
import { DuplicateMatchesCard } from "../../components/complaints/DuplicateMatchesCard";
import { HistoryTimeline } from "../../components/complaints/HistoryTimeline";
import { RecommendationPanel } from "../../components/complaints/RecommendationPanel";
import { useToast } from "../../hooks/useToast";
import { complaintService } from "../../services/complaintService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function ComplaintDetailPage() {
  const { complaintId } = useParams();
  const toast = useToast();
  const [complaint, setComplaint] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [detail, hist] = await Promise.all([
        complaintService.getComplaintDetail(complaintId),
        complaintService.getComplaintHistory(complaintId),
      ]);
      setComplaint(detail);
      setHistory(hist || []);
    } catch (err) {
      setError(extractApiError(err, "Unable to load complaint details."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canReopen = complaint && ["Resolved", "Rejected"].includes(complaint.status);

  const handleReopen = async () => {
    setReopening(true);
    try {
      await complaintService.reopenComplaint(complaint.id, reopenReason.trim());
      toast.success(`Complaint #${complaint.id} reopened.`);
      setReopenOpen(false);
      setReopenReason("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to reopen complaint."));
    } finally {
      setReopening(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error || !complaint) {
    return (
      <div className="space-y-4">
        <Link to="/student/complaints" className="inline-flex items-center gap-1.5 text-sm text-enterprise-blue hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to My Complaints
        </Link>
        <ErrorBanner message={error || "Complaint not found."} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/student/complaints" className="inline-flex items-center gap-1.5 text-xs font-medium text-enterprise-blue hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Complaints
          </Link>
          <h1 className="mt-2 text-xl font-semibold text-enterprise-navy dark:text-white">
            Complaint #{complaint.id} {complaint.title ? `— ${complaint.title}` : ""}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Submitted {formatDateTime(complaint.created_at)}
            {complaint.resolved_at ? ` · Resolved ${formatDateTime(complaint.resolved_at)}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={complaint.severity} safetyFlagged={complaint.safety_flagged} />
          <StatusBadge status={complaint.status} />
          {canReopen && (
            <Button variant="secondary" size="sm" onClick={() => setReopenOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reopen Complaint
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader
          title="Submitted Record & Routing"
          subtitle={`Category: ${complaint.category} · Assigned Department: ${complaint.department_name || "Unassigned"}`}
        />
        <CardBody className="space-y-4 text-sm">
          <p className="whitespace-pre-wrap leading-relaxed text-enterprise-navy dark:text-slate-100">
            {complaint.raw_text}
          </p>
          <div className="grid gap-3 border-t border-enterprise-grey pt-3 text-xs dark:border-enterprise-slate sm:grid-cols-3">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Location: </span>
              <span className="font-medium">{complaint.location || "Not specified"}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Assigned Staff: </span>
              <span className="font-medium">
                {complaint.active_assignment?.assigned_to_name || "Department Queue"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Human Review: </span>
              <span className="font-medium">{complaint.needs_human_review ? "Pending Review" : "Cleared"}</span>
            </div>
          </div>
          {complaint.resolution_notes && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-100">
              <p className="font-semibold">Latest Resolution / Staff Note</p>
              <p className="mt-1">{complaint.resolution_notes}</p>
            </div>
          )}
        </CardBody>
      </Card>

      <DuplicateMatchesCard analysis={complaint.analysis} />
      <AnalysisPanel analysis={complaint.analysis} showModelDetails={false} />
      <RecommendationPanel recommendation={complaint.recommendation} />
      <HistoryTimeline history={history} />

      <Modal
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        title={`Reopen Complaint #${complaint.id}`}
        subtitle="Provide a reason if the issue persists or was not fully resolved."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReopenOpen(false)} disabled={reopening}>
              Cancel
            </Button>
            <Button onClick={handleReopen} disabled={reopening}>
              {reopening ? "Reopening..." : "Confirm Reopen"}
            </Button>
          </>
        }
      >
        <div>
          <label htmlFor="reopen-note" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
            Reason for Reopening (Optional)
          </label>
          <textarea
            id="reopen-note"
            rows={3}
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            placeholder="Describe why this complaint needs further attention..."
          />
        </div>
      </Modal>
    </div>
  );
}
