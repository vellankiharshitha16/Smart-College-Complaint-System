import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, FilePlus2 } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { SeverityBadge, StatusBadge } from "../../components/complaints/Badges";
import { AnalysisPanel } from "../../components/complaints/AnalysisPanel";
import { DuplicateMatchesCard } from "../../components/complaints/DuplicateMatchesCard";
import { RecommendationPanel } from "../../components/complaints/RecommendationPanel";
import { useToast } from "../../hooks/useToast";
import { complaintService } from "../../services/complaintService";
import { extractApiError } from "../../utils/formatters";
import { complaintCreateSchema } from "../../utils/validators";

export function SubmitComplaintPage() {
  const toast = useToast();
  const [serverError, setServerError] = useState("");
  const [createdComplaint, setCreatedComplaint] = useState(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(complaintCreateSchema),
    defaultValues: { title: "", location: "", complaint_text: "" },
  });

  const textValue = watch("complaint_text") || "";

  const onSubmit = async (values) => {
    setServerError("");
    try {
      const payload = {
        complaint_text: values.complaint_text,
        title: values.title?.trim() || null,
        location: values.location?.trim() || null,
      };
      const result = await complaintService.submitComplaint(payload);
      setCreatedComplaint(result);
      toast.success(`Complaint #${result.id} submitted and routed to ${result.department_name || "triage"}.`);
    } catch (err) {
      setServerError(extractApiError(err, "Unable to submit complaint."));
    }
  };

  if (createdComplaint) {
    return (
      <div className="space-y-6">
        <Card className="border-emerald-300 dark:border-emerald-800/60">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-enterprise-navy dark:text-white">
                  Complaint #{createdComplaint.id} Submitted
                </h1>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Assigned to <strong>{createdComplaint.department_name || "Administrative Office"}</strong>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={createdComplaint.severity} safetyFlagged={createdComplaint.safety_flagged} />
                  <StatusBadge status={createdComplaint.status} />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setCreatedComplaint(null);
                  reset();
                }}
              >
                Submit Another
              </Button>
              <Link to={`/student/complaints/${createdComplaint.id}`}>
                <Button>
                  View Details
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <DuplicateMatchesCard analysis={createdComplaint.analysis} />
        <AnalysisPanel analysis={createdComplaint.analysis} />
        <RecommendationPanel recommendation={createdComplaint.recommendation} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">Submit a Complaint</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Your complaint is automatically categorized, assessed by safety/severity rules, checked for duplicates, and routed.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Complaint Details"
          subtitle="Provide clear location and issue details to help route your request accurately."
        />
        <CardBody>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <ErrorBanner message={serverError} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="comp-title" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  Short Subject (Optional)
                </label>
                <input
                  id="comp-title"
                  type="text"
                  {...register("title")}
                  className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  placeholder="e.g. Hostel Wi-Fi outage"
                />
                {errors.title && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.title.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="comp-loc" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  Campus Location (Optional)
                </label>
                <input
                  id="comp-loc"
                  type="text"
                  {...register("location")}
                  className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  placeholder="e.g. Block B, 2nd Floor"
                />
                {errors.location && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.location.message}</p>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="comp-text" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  Complaint Description *
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {textValue.length} / 5000
                </span>
              </div>
              <textarea
                id="comp-text"
                rows={5}
                {...register("complaint_text")}
                className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                placeholder="Describe the issue clearly (minimum 5 characters)..."
              />
              {errors.complaint_text && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.complaint_text.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Link to="/student">
                <Button variant="secondary">Cancel</Button>
              </Link>
              <Button type="submit" disabled={isSubmitting}>
                <FilePlus2 className="h-4 w-4" />
                {isSubmitting ? "Analyzing & Submitting..." : "Submit Complaint"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
