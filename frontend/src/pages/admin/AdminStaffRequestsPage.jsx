import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Modal } from "../../components/common/Modal";
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminStaffRequestsPage() {
  const toast = useToast();
  const [filter, setFilter] = useState("pending");
  const [requests, setRequests] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [approveTarget, setApproveTarget] = useState(null);
  const [approveDeptId, setApproveDeptId] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectNote, setRejectNote] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [reqs, depts] = await Promise.all([
        adminService.listStaffRequests(filter === "all" ? undefined : filter),
        adminService.listDepartments(),
      ]);
      setRequests(reqs || []);
      setDepartments((depts || []).filter((d) => d.is_active));
    } catch (err) {
      setError(extractApiError(err, "Unable to load staff requests."));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const deptNameById = (id) => departments.find((d) => d.id === id)?.name || (id ? `Dept #${id}` : "—");

  const openApproveModal = (userRow) => {
    setApproveTarget(userRow);
    const defaultId =
      userRow.requested_department_id && departments.some((d) => d.id === userRow.requested_department_id)
        ? String(userRow.requested_department_id)
        : departments[0]
        ? String(departments[0].id)
        : "";
    setApproveDeptId(defaultId);
    setApproveNote("");
  };

  const handleApprove = async () => {
    if (!approveTarget || !approveDeptId) {
      toast.error("An active department must be assigned to approve staff.");
      return;
    }
    setSubmitting(true);
    try {
      await adminService.approveStaffRequest(approveTarget.id, {
        department_id: Number(approveDeptId),
        note: approveNote.trim() || undefined,
      });
      toast.success(`Approved ${approveTarget.full_name} and assigned department.`);
      setApproveTarget(null);
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Approval failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setSubmitting(true);
    try {
      await adminService.rejectStaffRequest(rejectTarget.id, {
        note: rejectNote.trim() || undefined,
      });
      toast.info(`Rejected request from ${rejectTarget.full_name}.`);
      setRejectTarget(null);
      setRejectNote("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Rejection failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: "full_name",
      header: "Applicant",
      render: (row) => (
        <div>
          <p className="font-medium text-enterprise-navy dark:text-white">{row.full_name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{row.email}</p>
        </div>
      ),
    },
    {
      key: "requested_department_id",
      header: "Requested / Assigned Dept",
      render: (row) => (
        <div className="text-xs">
          <p>Requested: {deptNameById(row.requested_department_id)}</p>
          {row.department_id && (
            <p className="font-medium text-enterprise-navy dark:text-slate-200">
              Assigned: {deptNameById(row.department_id)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "approval_status",
      header: "Status",
      render: (row) => {
        const badge =
          row.approval_status === "approved"
            ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            : row.approval_status === "rejected"
            ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
            : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200";
        return (
          <span className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium capitalize ${badge}`}>
            {row.approval_status}
          </span>
        );
      },
    },
    {
      key: "approval_note",
      header: "Note",
      render: (row) => <span className="text-xs text-slate-600 dark:text-slate-300">{row.approval_note || "—"}</span>,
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
    {
      key: "actions",
      header: "Actions",
      render: (row) =>
        row.approval_status === "pending" ? (
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => openApproveModal(row)}>
              <Check className="h-3.5 w-3.5" />
              Approve
            </Button>
            <Button size="sm" variant="danger" onClick={() => setRejectTarget(row)}>
              <X className="h-3.5 w-3.5" />
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Processed</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
            Staff Registration Approvals
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Assign an active department when approving pending staff requests. All actions are logged in audit records.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-enterprise-grey bg-white p-0.5 dark:border-enterprise-slate dark:bg-enterprise-navy">
          {["pending", "approved", "rejected", "all"].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                filter === tab
                  ? "bg-enterprise-navy text-white dark:bg-enterprise-blue"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />

      <Card>
        <DataTable
          columns={columns}
          rows={requests}
          loading={loading}
          emptyTitle="No staff requests"
          emptyDescription={`There are no ${filter === "all" ? "" : filter + " "}staff registration requests.`}
        />
      </Card>

      {/* Approve Modal */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title={`Approve Staff Request — ${approveTarget?.full_name || ""}`}
        subtitle="Select the department this staff member will manage."
        footer={
          <>
            <Button variant="secondary" onClick={() => setApproveTarget(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleApprove} disabled={submitting || !approveDeptId}>
              {submitting ? "Approving..." : "Approve & Assign Department"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="approve-dept" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Assigned Department *
            </label>
            <select
              id="approve-dept"
              value={approveDeptId}
              onChange={(e) => setApproveDeptId(e.target.value)}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="approve-note" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Approval Note (Optional)
            </label>
            <input
              id="approve-note"
              type="text"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="Verified staff identity"
            />
          </div>
        </div>
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject Staff Request — ${rejectTarget?.full_name || ""}`}
        subtitle="Rejected applicants remain inactive and cannot access staff endpoints."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleReject} disabled={submitting}>
              {submitting ? "Rejecting..." : "Confirm Rejection"}
            </Button>
          </>
        }
      >
        <div>
          <label htmlFor="reject-note" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
            Rejection Reason (Optional)
          </label>
          <textarea
            id="reject-note"
            rows={3}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            placeholder="Reason for rejecting this request..."
          />
        </div>
      </Modal>
    </div>
  );
}
