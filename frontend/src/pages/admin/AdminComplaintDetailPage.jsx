import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle, ClipboardCheck, UserCheck } from "lucide-react";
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
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { complaintService } from "../../services/complaintService";
import { staffService } from "../../services/staffService";
import { CATEGORIES, COMPLAINT_STATUSES, SEVERITY_LEVELS } from "../../utils/constants";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminComplaintDetailPage() {
  const { complaintId } = useParams();
  const toast = useToast();

  const [complaint, setComplaint] = useState(null);
  const [history, setHistory] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [staffUsers, setStaffUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [assignDeptId, setAssignDeptId] = useState("");
  const [assignStaffId, setAssignStaffId] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [nextStatus, setNextStatus] = useState("In Progress");
  const [statusNotes, setStatusNotes] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [revCategory, setRevCategory] = useState("");
  const [revSeverity, setRevSeverity] = useState("");
  const [revDeptId, setRevDeptId] = useState("");
  const [revNote, setRevNote] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [detail, hist, depts, staffList] = await Promise.all([
        complaintService.getComplaintDetail(complaintId),
        complaintService.getComplaintHistory(complaintId),
        adminService.listDepartments(),
        adminService.listUsers("staff"),
      ]);
      setComplaint(detail);
      setHistory(hist || []);
      setDepartments((depts || []).filter((d) => d.is_active));
      setStaffUsers((staffList || []).filter((u) => u.is_active && u.approval_status === "approved"));
      setAssignDeptId(detail.department_id ? String(detail.department_id) : "");
      setAssignStaffId(
        detail.active_assignment?.assigned_to_user_id
          ? String(detail.active_assignment.assigned_to_user_id)
          : ""
      );
      setNextStatus(detail.status);
      setRevCategory(detail.category);
      setRevSeverity(detail.severity);
      setRevDeptId(detail.department_id ? String(detail.department_id) : "");
    } catch (err) {
      setError(extractApiError(err, "Unable to load complaint."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const deptStaffOptions = staffUsers.filter(
    (u) => !assignDeptId || u.department_id === Number(assignDeptId)
  );

  const handleAssign = async (e) => {
    e.preventDefault();
    setAssigning(true);
    try {
      await staffService.updateAssignment(complaint.id, {
        department_id: assignDeptId ? Number(assignDeptId) : undefined,
        assigned_to_user_id: assignStaffId ? Number(assignStaffId) : null,
        notes: assignNote.trim() || undefined,
      });
      toast.success("Complaint assignment updated.");
      setAssignNote("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to assign complaint."));
    } finally {
      setAssigning(false);
    }
  };

  const executeStatusUpdate = async () => {
    setUpdatingStatus(true);
    try {
      await staffService.updateStatus(complaint.id, {
        status: nextStatus,
        resolution_notes: statusNotes.trim() || undefined,
      });
      toast.success(`Status updated to ${nextStatus}.`);
      setConfirmOpen(false);
      setStatusNotes("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Status update failed."));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleReview = async (e) => {
    e.preventDefault();
    setSavingReview(true);
    try {
      await staffService.submitHumanReview(complaint.id, {
        corrected_category: revCategory || undefined,
        corrected_severity: revSeverity || undefined,
        corrected_department_id: revDeptId ? Number(revDeptId) : undefined,
        review_note: revNote.trim() || undefined,
        clear_human_review_flag: true,
      });
      toast.success("Administrative review and rerouting saved.");
      setRevNote("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to save review."));
    } finally {
      setSavingReview(false);
    }
  };

  if (loading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (error || !complaint) {
    return (
      <div className="space-y-4">
        <Link to="/admin/complaints" className="inline-flex items-center gap-1.5 text-sm text-enterprise-blue hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to All Complaints
        </Link>
        <ErrorBanner message={error || "Complaint not found."} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/admin/complaints" className="inline-flex items-center gap-1.5 text-xs font-medium text-enterprise-blue hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to All Complaints
          </Link>
          <h1 className="mt-2 text-xl font-semibold text-enterprise-navy dark:text-white">
            Admin Oversight: Complaint #{complaint.id}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Student: {complaint.student_name || `#${complaint.student_id}`} · Created{" "}
            {formatDateTime(complaint.created_at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SeverityBadge severity={complaint.severity} safetyFlagged={complaint.safety_flagged} />
          <StatusBadge status={complaint.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Complaint Details"
              subtitle={`Department: ${complaint.department_name || "Unassigned"} · Location: ${complaint.location || "Not specified"}`}
            />
            <CardBody className="text-sm">
              <p className="whitespace-pre-wrap leading-relaxed text-enterprise-navy dark:text-slate-100">
                {complaint.raw_text}
              </p>
            </CardBody>
          </Card>

          <DuplicateMatchesCard analysis={complaint.analysis} />
          <AnalysisPanel analysis={complaint.analysis} showModelDetails />
          <RecommendationPanel recommendation={complaint.recommendation} />
          <HistoryTimeline history={history} />
        </div>

        <div className="space-y-5">
          {/* Assign to Department & Specific Staff */}
          <Card>
            <CardHeader title="Assign Department & Staff" />
            <CardBody>
              <form onSubmit={handleAssign} className="space-y-3">
                <div>
                  <label htmlFor="adm-dept" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    Department
                  </label>
                  <select
                    id="adm-dept"
                    value={assignDeptId}
                    onChange={(e) => {
                      setAssignDeptId(e.target.value);
                      setAssignStaffId("");
                    }}
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="adm-staff" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    Specific Staff Member (Optional)
                  </label>
                  <select
                    id="adm-staff"
                    value={assignStaffId}
                    onChange={(e) => setAssignStaffId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  >
                    <option value="">Department Queue (Unassigned)</option>
                    {deptStaffOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({u.email})
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  placeholder="Assignment note (optional)"
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                />

                <Button type="submit" className="w-full" disabled={assigning}>
                  <UserCheck className="h-4 w-4" />
                  {assigning ? "Saving..." : "Apply Assignment"}
                </Button>
              </form>
            </CardBody>
          </Card>

          {/* Status Override */}
          <Card>
            <CardHeader title="Administrative Status" />
            <CardBody className="space-y-3">
              <select
                aria-label="Admin status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              >
                {COMPLAINT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={statusNotes}
                onChange={(e) => setStatusNotes(e.target.value)}
                placeholder="Resolution / status notes"
                className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
              <Button
                className="w-full"
                onClick={() =>
                  nextStatus === "Resolved" || nextStatus === "Rejected"
                    ? setConfirmOpen(true)
                    : executeStatusUpdate()
                }
                disabled={updatingStatus}
              >
                <CheckCircle className="h-4 w-4" />
                Update Status
              </Button>
            </CardBody>
          </Card>

          {/* Review & Reroute */}
          <Card>
            <CardHeader title="Review & Reroute" />
            <CardBody>
              <form onSubmit={handleReview} className="space-y-3">
                <select
                  aria-label="Review category"
                  value={revCategory}
                  onChange={(e) => setRevCategory(e.target.value)}
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Review severity"
                  value={revSeverity}
                  onChange={(e) => setRevSeverity(e.target.value)}
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                >
                  {SEVERITY_LEVELS.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Reroute department"
                  value={revDeptId}
                  onChange={(e) => setRevDeptId(e.target.value)}
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={revNote}
                  onChange={(e) => setRevNote(e.target.value)}
                  placeholder="Review / reroute reason"
                  className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                />
                <Button type="submit" variant="secondary" className="w-full" disabled={savingReview}>
                  <ClipboardCheck className="h-4 w-4" />
                  {savingReview ? "Saving..." : "Save Review & Reroute"}
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={executeStatusUpdate}
        loading={updatingStatus}
        title={`Confirm Status Change to ${nextStatus}`}
        message={`Mark Complaint #${complaint.id} as ${nextStatus}?`}
        confirmLabel={`Confirm ${nextStatus}`}
        confirmVariant={nextStatus === "Rejected" ? "danger" : "primary"}
      />
    </div>
  );
}
