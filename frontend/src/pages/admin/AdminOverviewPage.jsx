import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, Clock, ShieldAlert } from "lucide-react";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Skeleton } from "../../components/common/Skeleton";
import { StatCard } from "../../components/common/StatCard";
import { DistributionBarChart, TrendAreaChart } from "../../components/charts/AnalyticsCharts";
import { adminService } from "../../services/adminService";
import { extractApiError, formatHours } from "../../utils/formatters";

function toChartArray(distObj) {
  return Object.entries(distObj || {}).map(([name, count]) => ({ name, count }));
}

export function AdminOverviewPage() {
  const today = new Date();
  const [mode, setMode] = useState("daily");
  const [targetDate, setTargetDate] = useState(today.toISOString().slice(0, 10));
  const [year, setYear] = useState(today.getUTCFullYear());
  const [month, setMonth] = useState(today.getUTCMonth() + 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res =
        mode === "daily"
          ? await adminService.getDailyAnalytics(targetDate)
          : await adminService.getMonthlyAnalytics(year, month);
      setData(res);
    } catch (err) {
      setError(extractApiError(err, "Unable to load analytics."));
    } finally {
      setLoading(false);
    }
  }, [mode, targetDate, year, month]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const categoryData = useMemo(() => toChartArray(data?.category_distribution), [data]);
  const severityData = useMemo(() => {
    const order = ["Critical", "High", "Medium", "Low"];
    const dist = data?.severity_distribution || {};
    return order.filter((k) => dist[k] !== undefined).map((k) => ({ name: k, count: dist[k] }));
  }, [data]);
  const departmentData = useMemo(() => toChartArray(data?.department_distribution), [data]);
  const trendData = useMemo(
    () => Object.entries(data?.daily_trend || {}).map(([date, count]) => ({ date, count })),
    [data]
  );

  const recurringCols = [
    { key: "pattern", header: "Normalized Pattern" },
    { key: "category", header: "Category" },
    { key: "occurrences", header: "Occurrences" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
            Executive Complaint Analytics
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Deterministic Python & SQL metrics with period-over-period comparisons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-enterprise-grey bg-white p-0.5 dark:border-enterprise-slate dark:bg-enterprise-navy">
            {["daily", "monthly"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  mode === m
                    ? "bg-enterprise-navy text-white dark:bg-enterprise-blue"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {mode === "daily" ? (
            <input
              type="date"
              aria-label="Analytics date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="number"
                aria-label="Analytics year"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-20 rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
              <select
                aria-label="Analytics month"
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="rounded-md border border-enterprise-grey bg-white px-2.5 py-1.5 text-xs text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              >
                {Array.from({ length: 12 }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Month {i + 1}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadAnalytics} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Complaints"
          value={loading ? "—" : data?.total_complaints ?? 0}
          delta={data?.comparison_with_previous_period?.total_delta}
          icon={ClipboardList}
        />
        <StatCard
          label="Unresolved in Period"
          value={loading ? "—" : data?.unresolved_complaints ?? 0}
          helper={
            typeof data?.system_open_backlog === "number"
              ? `Open backlog: ${data.system_open_backlog}`
              : undefined
          }
          icon={AlertTriangle}
        />
        <StatCard
          label="Safety Flagged"
          value={loading ? "—" : data?.safety_flagged_count ?? 0}
          helper={`Duplicates flagged: ${data?.possible_duplicate_count ?? 0}`}
          icon={ShieldAlert}
        />
        <StatCard
          label="Avg Resolution Time"
          value={loading ? "—" : formatHours(data?.resolution_time_stats?.avg_hours)}
          helper={`Median: ${formatHours(data?.resolution_time_stats?.median_hours)}`}
          icon={Clock}
        />
      </div>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Category Distribution" subtitle="Count of complaints per predicted/reviewed category" />
              <CardBody>
                <DistributionBarChart data={categoryData} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Severity Distribution" subtitle="Rule-based operational severity breakdown" />
              <CardBody>
                <DistributionBarChart data={severityData} colorBySeverity />
              </CardBody>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Department-Wise Volume" subtitle="Complaints routed per department" />
              <CardBody>
                <DistributionBarChart data={departmentData} horizontal />
              </CardBody>
            </Card>

            {mode === "monthly" ? (
              <Card>
                <CardHeader title="Daily Complaint Trend" subtitle="Daily submission volume within selected month" />
                <CardBody>
                  <TrendAreaChart data={trendData} />
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardHeader title="Resolution Time Summary" subtitle="Computed across resolved complaints in period" />
                <CardBody className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md border border-enterprise-grey p-3 dark:border-enterprise-slate">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Resolved Count</p>
                    <p className="mt-1 text-lg font-semibold">{data?.resolution_time_stats?.resolved_count ?? 0}</p>
                  </div>
                  <div className="rounded-md border border-enterprise-grey p-3 dark:border-enterprise-slate">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Median Time</p>
                    <p className="mt-1 text-lg font-semibold">{formatHours(data?.resolution_time_stats?.median_hours)}</p>
                  </div>
                  <div className="rounded-md border border-enterprise-grey p-3 dark:border-enterprise-slate">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Minimum Time</p>
                    <p className="mt-1 text-lg font-semibold">{formatHours(data?.resolution_time_stats?.min_hours)}</p>
                  </div>
                  <div className="rounded-md border border-enterprise-grey p-3 dark:border-enterprise-slate">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Maximum Time</p>
                    <p className="mt-1 text-lg font-semibold">{formatHours(data?.resolution_time_stats?.max_hours)}</p>
                  </div>
                </CardBody>
              </Card>
            )}
          </div>

          <Card>
            <CardHeader
              title="Recurring Complaint Patterns"
              subtitle="Repeated normalized complaint texts occurring 2+ times in the selected period"
            />
            <DataTable
              columns={recurringCols}
              rows={(data?.recurring_patterns || []).map((r, i) => ({ ...r, id: i }))}
              emptyTitle="No recurring patterns in this period"
              emptyDescription="Repeated issues will surface here automatically."
            />
          </Card>
        </>
      )}
    </div>
  );
}
