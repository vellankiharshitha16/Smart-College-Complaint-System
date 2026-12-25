import { useCallback, useEffect, useState } from "react";
import { FilePlus2, FileText } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Modal } from "../../components/common/Modal";
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminReportsPage() {
  const toast = useToast();
  const today = new Date();
  const [reports, setReports] = useState([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [genType, setGenType] = useState("daily");
  const [genDate, setGenDate] = useState(today.toISOString().slice(0, 10));
  const [genYear, setGenYear] = useState(today.getUTCFullYear());
  const [genMonth, setGenMonth] = useState(today.getUTCMonth() + 1);
  const [generating, setGenerating] = useState(false);

  const [selectedReport, setSelectedReport] = useState(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.listReports(typeFilter || undefined);
      setReports(data || []);
    } catch (err) {
      setError(extractApiError(err, "Unable to load management reports."));
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const payload =
        genType === "daily"
          ? { report_type: "daily", target_date: genDate }
          : { report_type: "monthly", year: genYear, month: genMonth };
      const created = await adminService.generateReport(payload);
      toast.success(`Generated ${created.title}`);
      await loadReports();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to generate report."));
    } finally {
      setGenerating(false);
    }
  };

  const columns = [
    {
      key: "title",
      header: "Report Title",
      render: (row) => (
        <div>
          <p className="font-medium text-enterprise-navy dark:text-white">{row.title}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.period_start} to {row.period_end}
          </p>
        </div>
      ),
    },
    {
      key: "report_type",
      header: "Type",
      render: (row) => <span className="text-xs font-semibold capitalize">{row.report_type}</span>,
    },
    {
      key: "generator_mode",
      header: "Engine",
      render: (row) => <span className="font-mono text-xs">{row.generator_mode}</span>,
    },
    {
      key: "created_at",
      header: "Generated",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Inspect",
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedReport(row)}>
          <FileText className="h-3.5 w-3.5" />
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
          Management Reports
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Python & SQL verified analytics reports (optional Gemini narrative summary only when configured).
        </p>
      </div>

      <ErrorBanner message={error} onRetry={loadReports} />

      <Card>
        <CardHeader title="Generate New Report" />
        <CardBody className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Report Type
            </label>
            <select
              value={genType}
              onChange={(e) => setGenType(e.target.value)}
              className="mt-1 rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="daily">Daily</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>

          {genType === "daily" ? (
            <div>
              <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                Target Date
              </label>
              <input
                type="date"
                value={genDate}
                onChange={(e) => setGenDate(e.target.value)}
                className="mt-1 rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  Year
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={genYear}
                  onChange={(e) => setGenYear(Number(e.target.value))}
                  className="mt-1 w-24 rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  Month
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={genMonth}
                  onChange={(e) => setGenMonth(Number(e.target.value))}
                  className="mt-1 w-20 rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                />
              </div>
            </>
          )}

          <Button onClick={handleGenerate} disabled={generating}>
            <FilePlus2 className="h-4 w-4" />
            {generating ? "Generating..." : "Generate Report"}
          </Button>
        </CardBody>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-enterprise-grey px-4 py-3 dark:border-enterprise-slate">
          <span className="text-sm font-semibold text-enterprise-navy dark:text-white">
            Generated Reports
          </span>
          <select
            aria-label="Filter reports by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1 text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="">All Types</option>
            <option value="daily">Daily</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>

        <DataTable
          columns={columns}
          rows={reports}
          loading={loading}
          emptyTitle="No reports generated yet"
          emptyDescription="Generate a daily or monthly report above."
        />
      </Card>

      <Modal
        open={Boolean(selectedReport)}
        onClose={() => setSelectedReport(null)}
        title={selectedReport?.title || "Report Details"}
        subtitle={selectedReport ? `Engine: ${selectedReport.generator_mode}` : undefined}
        maxWidth="max-w-2xl"
      >
        {selectedReport && (
          <div className="space-y-4 text-sm">
            <div className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3.5 text-xs leading-relaxed dark:border-enterprise-slate dark:bg-enterprise-graphite">
              {selectedReport.narrative_summary}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-enterprise-navy dark:text-slate-200">
                Verified Metrics JSON
              </p>
              <pre className="max-h-72 overflow-auto rounded-md border border-enterprise-grey bg-slate-50 p-3 font-mono text-[11px] dark:border-enterprise-slate dark:bg-slate-900">
                {JSON.stringify(selectedReport.metrics, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
