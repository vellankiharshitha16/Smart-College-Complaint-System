import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle, ClipboardCheck, MessageSquarePlus, UserCheck } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Skeleton } from "../../components/common/Skeleton";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { AnalysisPanel } from "../../components/complaints/AnalysisPanel";
import { DuplicateMatchesCard } from "../../components/complaints/DuplicateMatchesCard";
import { HistoryTimeline } from "../../components/complaints/HistoryTimeline";
import { RecommendationPanel } from "../../components/complaints/RecommendationPanel";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { complaintService } from "../../services/complaintService";
import { staffService } from "../../services/staffService";
import { ALLOWED_STAFF_TRANSITIONS, CATEGORIES, SEVERITY_LEVELS } from "../../utils/constants";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function StaffComplaintDetailPage() {
  const { complaintId } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [complaint, setComplaint] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Action states
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [nextStatus, setNextStatus] = useState("");
  const [statusNotes, setStatusNotes] = useState("");
  const [confirmStatusOpen, setConfirmStatusOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [noteText, setNoteText] = useState("");
  const [markResolution, setMarkResolution] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const [revCategory, setRevCategory] = useState("");
  const [revSeverity, setRevSeverity] = useState("");
  const [revNote, setRevNote] = useState("");
  const [clearFlag, setClearFlag] = useState(true);
  const [savingReview, setSavingReview] = useState(false);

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
      const allowed = ALLOWED_STAFF_TRANSITIONS[detail.status] || [];
      setNextStatus(allowed[0] || "");
      setRevCategory(detail.category);
      setRevSeverity(detail.severity);
    } catch (err) {
      setError(extractApiError(err, "Unable to load complaint."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelfAssign = async () => {
    setAssigning(true);
    try {
      await staffService.updateAssignment(complaint.id, {
        assigned_to_user_id: user.id,
        notes: assignNote.trim() || "Claimed by department staff.",
      });
      toast.success("Complaint assigned to you.");
      setAssignNote("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Assignment failed."));
    } finally {
      setAssigning(false);
    }
  };

  const executeStatusUpdate = async () => {
    if (!nextStatus) return;
    setUpdatingStatus(true);
    try {
      await staffService.updateStatus(complaint.id, {
        status: nextStatus,
        resolution_notes: statusNotes.trim() || undefined,
      });
      toast.success(`Status updated to ${nextStatus}.`);
      setConfirmStatusOpen(false);
      setStatusNotes("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Status update failed."));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleStatusSubmit = (e) => {
    e.preventDefault();
    if (!nextStatus) return;
    if (nextStatus === "Resolved" || nextStatus === "Rejected") {
      setConfirmStatusOpen(true);
    } else {
      executeStatusUpdate();
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (noteText.trim().length < 2) {
      toast.error("Please enter at least 2 characters for the note.");
      return;
    }
    setSavingNote(true);
    try {
      await staffService.addNote(complaint.id, {
        note: noteText.trim(),
        mark_as_resolution_note: markResolution,
      });
      toast.success("Note added to complaint history.");
      setNoteText("");
      setMarkResolution(false);
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to add note."));
    } finally {
      setSavingNote(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setSavingReview(true);
    try {
      await staffService.submitHumanReview(complaint.id, {
        corrected_category: revCategory || undefined,
        corrected_severity: revSeverity || undefined,
        review_note: revNote.trim() || undefined,
        clear_human_review_flag: clearFlag,
      });
      toast.success("Human review saved.");
      setRevNote("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to save human review."));
    } finally {
      setSavingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !complaint) {
    return (
      <div className="space-y-4">
        <Link to="/staff" className="inline-flex items-center gap-1.5 text-sm text-enterprise-blue hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Queue
        </Link>
        <ErrorBanner message={error || "Complaint not found."} onRetry={loadData} />
      </div>
    );
  }

  const allowedTransitions = ALLOWED_STAFF_TRANSITIONS[complaint.status] || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/staff" className="inline-flex items-center gap-1.5 text-xs font-medium text-enterprise-blue hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Department Queue
          </Link>
          <h1 className="mt-2 text-xl font-semibold text-enterprise-navy dark:text-white">
            Complaint #{complaint.id} {complaint.title ? `— ${complaint.title}` : ""}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Student: {complaint.student_name || `#${complaint.student_id}`} · Submitted{" "}
            {formatDateTime(complaint.created_at)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <SeverityBadge severity={complaint.severity} safetyFlagged={complaint.safety_flagged} />
          <StatusBadge status={complaint.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Details, NLP Analysis, Guidance, History */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Complaint Description"
              subtitle={`Department: ${complaint.department_name || "Unassigned"} · Location: ${complaint.location || "Not specified"}`}
            />
            <CardBody className="space-y-3 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed text-enterprise-navy dark:text-slate-100">
                {complaint.raw_text}
              </p>
              {complaint.resolution_notes && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-100">
                  <p className="font-semibold">Current Resolution Note</p>
                  <p className="mt-1">{complaint.resolution_notes}</p>
                </div>
              )}
            </CardBody>
          </Card>

          <DuplicateMatchesCard analysis={complaint.analysis} />
          <AnalysisPanel analysis={complaint.analysis} showModelDetails />
          <RecommendationPanel recommendation={complaint.recommendation} />
          <HistoryTimeline history={history} />
        </div>

        {/* Right Column: Staff Triage Controls */}
        <div className="space-y-5">
          {/* Self-Assign Card */}
          <Card>
            <CardHeader
              title="Staff Assignment"
              subtitle={
                complaint.active_assignment?.assigned_to_name
                  ? `Assigned to ${complaint.active_assignment.assigned_to_name}`
                  : "Currently unassigned in department queue"
              }
            />
            <CardBody className="space-y-3">
              <input
                type="text"
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                placeholder="Assignment note (optional)"
                className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
              <Button className="w-full" onClick={handleSelfAssign} disabled={assigning}>
                <UserCheck className="h-4 w-4" />
                {assigning ? "Assigning..." : "Claim / Assign to Me"}
              </Button>
            </CardBody>
          </Card>

          {/* Status Update Card */}
          <Card>
            <CardHeader title="Update Status" subtitle={`Current: ${complaint.status}`} />
            <CardBody>
              {allowedTransitions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No transitions available from current status.
                </p>
              ) : (
                <form onSubmit={handleStatusSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="staff-status" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                      Next Status
                    </label>
                    <select
                      id="staff-status"
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                      className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                    >
                      {allowedTransitions.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="staff-status-notes" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                      Status / Resolution Notes
                    </label>
                    <textarea
                      id="staff-status-notes"
                      rows={2}
                      value={statusNotes}
                      onChange={(e) => setStatusNotes(e.target.value)}
                      className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                      placeholder="Optional update or resolution details"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={updatingStatus}>
                    <CheckCircle className="h-4 w-4" />
                    {updatingStatus ? "Updating..." : "Update Status"}
                  </Button>
                </form>
              )}
            </CardBody>
          </Card>

          {/* Add Internal / Resolution Note */}
          <Card>
            <CardHeader title="Add Progress Note" />
            <CardBody>
              <form onSubmit={handleAddNote} className="space-y-3">
                <textarea
                  aria-label="Staff progress note"
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  placeholder="Log inspection findings or next steps..."
                />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-enterprise-slate dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={markResolution}
                    onChange={(e) => setMarkResolution(e.target.checked)}
                  />
                  Mark as resolution note
                </label>
                <Button type="submit" variant="secondary" className="w-full" disabled={savingNote}>
                  <MessageSquarePlus className="h-4 w-4" />
                  {savingNote ? "Saving..." : "Add Note"}
                </Button>
              </form>
            </CardBody>
          </Card>

          {/* Human Review & Override */}
          <Card>
            <CardHeader
              title="Classification & Severity Review"
              subtitle={complaint.needs_human_review ? "Flagged for human verification" : "Reviewed / cleared"}
            />
            <CardBody>
              <form onSubmit={handleReviewSubmit} className="space-y-3">
                <div>
                  <label htmlFor="rev-cat" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    Category
                  </label>
                  <select
                    id="rev-cat"
                    value={revCategory}
                    onChange={(e) => setRevCategory(e.target.value)}
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rev-sev" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    Severity
                  </label>
                  <select
                    id="rev-sev"
                    value={revSeverity}
                    onChange={(e) => setRevSeverity(e.target.value)}
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  >
                    {SEVERITY_LEVELS.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rev-note" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    Review Note
                  </label>
                  <input
                    id="rev-note"
                    type="text"
                    value={revNote}
                    onChange={(e) => setRevNote(e.target.value)}
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                    placeholder="Reason for adjustment or confirmation"
                  />
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-enterprise-slate dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={clearFlag}
                    onChange={(e) => setClearFlag(e.target.checked)}
                  />
                  Clear human-review flag
                </label>

                <Button type="submit" variant="secondary" className="w-full" disabled={savingReview}>
                  <ClipboardCheck className="h-4 w-4" />
                  {savingReview ? "Saving Review..." : "Save Human Review"}
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmStatusOpen}
        onClose={() => setConfirmStatusOpen(false)}
        onConfirm={executeStatusUpdate}
        loading={updatingStatus}
        title={`Confirm Status Change to ${nextStatus}`}
        message={`Are you sure you want to mark Complaint #${complaint.id} as ${nextStatus}? The student will be notified if email notifications are enabled.`}
        confirmLabel={`Confirm ${nextStatus}`}
        confirmVariant={nextStatus === "Rejected" ? "danger" : "primary"}
      />
    </div>
  );
}
