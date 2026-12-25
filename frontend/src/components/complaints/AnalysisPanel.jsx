import { AlertTriangle, Cpu, Info, ShieldAlert } from "lucide-react";
import { Card, CardBody, CardHeader } from "../common/Card";
import { SeverityBadge } from "./Badges";
import { formatConfidence, formatDateTime, formatHours } from "../../utils/formatters";

export function AnalysisPanel({ analysis, showModelDetails = true }) {
  if (!analysis) return null;

  return (
    <Card>
      <CardHeader
        title="Automated Triage Analysis"
        subtitle={
          showModelDetails
            ? `Model: ${analysis.model_name} (${analysis.model_version})`
            : "Rule-based severity & automated categorization"
        }
        action={<SeverityBadge severity={analysis.severity_level} safetyFlagged={analysis.safety_indicator_triggered} />}
      />
      <CardBody className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3 dark:border-enterprise-slate dark:bg-enterprise-graphite">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Predicted Category
            </p>
            <p className="mt-1 font-semibold text-enterprise-navy dark:text-white">
              {analysis.predicted_category}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Confidence: {formatConfidence(analysis.confidence_score)}
            </p>
          </div>

          <div className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3 dark:border-enterprise-slate dark:bg-enterprise-graphite">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Escalation Threshold
            </p>
            <p className="mt-1 font-semibold text-enterprise-navy dark:text-white">
              {formatHours(analysis.escalation_threshold_hours)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Provisional operational target
            </p>
          </div>

          <div className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3 dark:border-enterprise-slate dark:bg-enterprise-graphite">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Sentiment (Independent)
            </p>
            <p className="mt-1 font-semibold text-enterprise-navy dark:text-white">
              {analysis.sentiment_enabled ? analysis.sentiment_label || "Neutral" : "Disabled"}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {analysis.sentiment_enabled && analysis.sentiment_score !== null
                ? `Score: ${analysis.sentiment_score}`
                : "Not used for severity"}
            </p>
          </div>
        </div>

        {analysis.is_low_confidence && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Low Classifier Confidence — Flagged for Human Review</p>
              <p className="mt-0.5">
                Automated category confidence is below threshold; staff or admin review is recommended.
              </p>
            </div>
          </div>
        )}

        {analysis.safety_indicator_triggered && (
          <div className="flex items-start gap-2.5 rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Safety Indicator Escalation</p>
              <p className="mt-0.5">{analysis.severity_reason}</p>
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-enterprise-navy dark:text-slate-200">
            Severity Reasoning
          </p>
          <p className="mt-1 text-xs leading-relaxed text-enterprise-slate dark:text-slate-300">
            {analysis.severity_reason}
          </p>
          {Array.isArray(analysis.matched_rules) && analysis.matched_rules.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {analysis.matched_rules.map((rule) => (
                <span
                  key={rule}
                  className="rounded border border-enterprise-grey bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-300"
                >
                  {rule}
                </span>
              ))}
            </div>
          )}
        </div>

        {showModelDetails && Array.isArray(analysis.top_predictions) && analysis.top_predictions.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-enterprise-navy dark:text-slate-200">
              <Cpu className="h-3.5 w-3.5 text-enterprise-blue" />
              Top Classifier Predictions
            </p>
            <div className="space-y-1.5">
              {analysis.top_predictions.map((pred) => (
                <div key={pred.category} className="flex items-center gap-3 text-xs">
                  <span className="w-32 truncate text-enterprise-slate dark:text-slate-300">
                    {pred.category}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-enterprise-blue transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.round((pred.confidence || 0) * 100))}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-slate-600 dark:text-slate-400">
                    {formatConfidence(pred.confidence)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {analysis.reviewed_at && (
          <div className="flex items-start gap-2 rounded-md border border-enterprise-grey bg-slate-50 p-3 text-xs text-enterprise-slate dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-enterprise-blue" />
            <div>
              <p className="font-medium">
                Human review completed on {formatDateTime(analysis.reviewed_at)}
              </p>
              {analysis.review_note && <p className="mt-0.5">Note: {analysis.review_note}</p>}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
