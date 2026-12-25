import { useCallback, useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Skeleton } from "../../components/common/Skeleton";
import { StatCard } from "../../components/common/StatCard";
import { adminService } from "../../services/adminService";
import { extractApiError } from "../../utils/formatters";

export function AdminNlpMetricsPage() {
  const [report, setReport] = useState(null);
  const [selectedModelKey, setSelectedModelKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadEval = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.getNlpEvaluation();
      setReport(data);
      setSelectedModelKey(data?.selected_model || "tfidf_linear_svm");
    } catch (err) {
      setError(extractApiError(err, "Unable to load NLP evaluation report."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEval();
  }, [loadEval]);

  if (loading) {
    return <Skeleton className="h-72 w-full" />;
  }

  if (error || !report) {
    return <ErrorBanner message={error || "No evaluation data."} onRetry={loadEval} />;
  }

  const activeModel = report.models?.[selectedModelKey] || Object.values(report.models || {})[0];
  const perCategoryRows = Object.entries(activeModel?.per_category || {}).map(([category, metrics]) => ({
    id: category,
    category,
    ...metrics,
  }));

  const cols = [
    { key: "category", header: "Category" },
    { key: "precision", header: "Precision" },
    { key: "recall", header: "Recall" },
    { key: "f1_score", header: "F1 Score" },
    { key: "support", header: "Support" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
            NLP Category Classifier Evaluation
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Selected pipeline: <span className="font-mono">{report.selected_model}</span> ({report.model_version})
          </p>
        </div>

        <select
          aria-label="Inspect model metrics"
          value={selectedModelKey}
          onChange={(e) => setSelectedModelKey(e.target.value)}
          className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
        >
          {Object.keys(report.models || {}).map((key) => (
            <option key={key} value={key}>
              {key} {key === report.selected_model ? "(Selected)" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Original / Unique Rows" value={`${report.dataset_stats.original_rows} / ${report.dataset_stats.unique_normalized_rows}`} />
        <StatCard label="Template Groups" value={report.dataset_stats.template_group_count} helper={`Avg words: ${report.dataset_stats.avg_word_count_unique}`} />
        <StatCard label="Grouped CV Accuracy" value={activeModel?.accuracy} helper={activeModel?.evaluation_strategy} />
        <StatCard label="Grouped Macro F1" value={activeModel?.macro_f1} helper={`Weighted F1: ${activeModel?.weighted_f1}`} />
      </div>

      <Card className="border-amber-300 dark:border-amber-800/60">
        <CardHeader
          title="Documented Dataset & Model Limitations"
          action={<AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        />
        <CardBody>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-enterprise-slate dark:text-slate-300">
            {(report.limitations || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Per-Category Metrics (${selectedModelKey})`} />
        <DataTable columns={cols} rows={perCategoryRows} />
      </Card>
    </div>
  );
}
