import { useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Skeleton } from "../../components/common/Skeleton";
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminRulesPage() {
  const toast = useToast();
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [severityForm, setSeverityForm] = useState(null);
  const [recJson, setRecJson] = useState("");
  const [pendingSave, setPendingSave] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.listRules();
      setRules(data || []);
      const sev = (data || []).find((r) => r.rule_key === "severity_rules");
      if (sev?.payload) {
        setSeverityForm({
          thresholds: { ...(sev.payload.escalation_thresholds_hours || {}) },
          safety_critical_keywords: (sev.payload.safety_critical_keywords || []).join(", "),
          high_severity_keywords: (sev.payload.high_severity_keywords || []).join(", "),
          medium_severity_keywords: (sev.payload.medium_severity_keywords || []).join(", "),
          low_severity_keywords: (sev.payload.low_severity_keywords || []).join(", "),
          safety_categories_boost: sev.payload.safety_categories_boost || [],
        });
      }
      const rec = (data || []).find((r) => r.rule_key === "recommendation_rules");
      if (rec?.payload) {
        setRecJson(JSON.stringify(rec.payload, null, 2));
      }
    } catch (err) {
      setError(extractApiError(err, "Unable to load system rules."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const splitKeywords = (str) =>
    str
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSaveRule = async () => {
    if (!pendingSave) return;
    setSaving(true);
    try {
      if (pendingSave === "severity_rules" && severityForm) {
        await adminService.updateRule("severity_rules", {
          payload: {
            escalation_thresholds_hours: {
              Critical: Number(severityForm.thresholds.Critical || 2),
              High: Number(severityForm.thresholds.High || 12),
              Medium: Number(severityForm.thresholds.Medium || 24),
              Low: Number(severityForm.thresholds.Low || 72),
            },
            safety_critical_keywords: splitKeywords(severityForm.safety_critical_keywords),
            high_severity_keywords: splitKeywords(severityForm.high_severity_keywords),
            medium_severity_keywords: splitKeywords(severityForm.medium_severity_keywords),
            low_severity_keywords: splitKeywords(severityForm.low_severity_keywords),
            safety_categories_boost: severityForm.safety_categories_boost,
          },
        });
      } else if (pendingSave === "recommendation_rules") {
        const parsed = JSON.parse(recJson);
        await adminService.updateRule("recommendation_rules", { payload: parsed });
      }
      toast.success(`Updated '${pendingSave}'.`);
      setPendingSave(null);
      await loadRules();
    } catch (err) {
      toast.error(extractApiError(err, "Failed to save rule (check JSON syntax if editing recommendations)."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Skeleton className="h-64 w-full" />;
  }

  const sevMeta = rules.find((r) => r.rule_key === "severity_rules");
  const recMeta = rules.find((r) => r.rule_key === "recommendation_rules");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
          Severity Rules & Escalation Configuration
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Rule-based operational triage thresholds and keyword lists. Sample escalation defaults are editable.
        </p>
      </div>

      <ErrorBanner message={error} onRetry={loadRules} />

      {severityForm && (
        <Card>
          <CardHeader
            title="Severity & Escalation Rules (severity_rules)"
            subtitle={sevMeta ? `Last updated: ${formatDateTime(sevMeta.updated_at)}` : undefined}
            action={
              <Button size="sm" onClick={() => setPendingSave("severity_rules")}>
                <Save className="h-3.5 w-3.5" />
                Save Severity Rules
              </Button>
            }
          />
          <CardBody className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-4">
              {["Critical", "High", "Medium", "Low"].map((level) => (
                <div key={level}>
                  <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                    {level} Escalation (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={severityForm.thresholds[level] ?? ""}
                    onChange={(e) =>
                      setSeverityForm((prev) => ({
                        ...prev,
                        thresholds: { ...prev.thresholds, [level]: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                  />
                </div>
              ))}
            </div>

            {[
              { key: "safety_critical_keywords", label: "Safety Critical Keywords (comma-separated)" },
              { key: "high_severity_keywords", label: "High Severity Keywords (comma-separated)" },
              { key: "medium_severity_keywords", label: "Medium Severity Keywords (comma-separated)" },
              { key: "low_severity_keywords", label: "Low Severity Keywords (comma-separated)" },
            ].map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                  {field.label}
                </label>
                <textarea
                  rows={2}
                  value={severityForm[field.key]}
                  onChange={(e) =>
                    setSeverityForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 font-mono text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                />
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {recMeta && (
        <Card>
          <CardHeader
            title="Recommendation Templates (recommendation_rules)"
            subtitle={`Last updated: ${formatDateTime(recMeta.updated_at)}`}
            action={
              <Button size="sm" variant="secondary" onClick={() => setPendingSave("recommendation_rules")}>
                <Save className="h-3.5 w-3.5" />
                Save Recommendation Rules
              </Button>
            }
          />
          <CardBody>
            <textarea
              aria-label="Recommendation rules JSON"
              rows={10}
              value={recJson}
              onChange={(e) => setRecJson(e.target.value)}
              className="w-full rounded-md border border-enterprise-grey bg-white p-3 font-mono text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(pendingSave)}
        onClose={() => setPendingSave(null)}
        onConfirm={handleSaveRule}
        loading={saving}
        title="Confirm Rule Update"
        message={`Apply changes to '${pendingSave}'? New complaints will immediately use the updated rules.`}
        confirmLabel="Save Rule"
      />
    </div>
  );
}
