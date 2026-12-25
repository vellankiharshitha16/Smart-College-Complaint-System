import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "../../hooks/useTheme";

const SEVERITY_COLORS = {
  Critical: "#991B1B",
  High: "#C2410C",
  Medium: "#B45309",
  Low: "#64748B",
};

function useChartColors() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  return {
    grid: isDark ? "#334155" : "#E2E8F0",
    axis: isDark ? "#94A3B8" : "#475569",
    tooltipBg: isDark ? "#1E293B" : "#FFFFFF",
    tooltipBorder: isDark ? "#334155" : "#E2E8F0",
    tooltipText: isDark ? "#F8FAFC" : "#172B45",
    primaryBar: isDark ? "#6897C7" : "#4776A8",
    secondaryBar: isDark ? "#4776A8" : "#172B45",
  };
}

export function DistributionBarChart({ data, colorBySeverity = false, horizontal = false }) {
  const colors = useChartColors();
  if (!data || data.length === 0) {
    return <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">No data for selected period.</p>;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 16, left: horizontal ? 24 : 0, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
          {horizontal ? (
            <>
              <XAxis type="number" allowDecimals={false} tick={{ fill: colors.axis, fontSize: 11 }} />
              <YAxis
                type="category"
                dataKey="name"
                width={120}
                tick={{ fill: colors.axis, fontSize: 11 }}
              />
            </>
          ) : (
            <>
              <XAxis dataKey="name" tick={{ fill: colors.axis, fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={48} />
              <YAxis allowDecimals={false} tick={{ fill: colors.axis, fontSize: 11 }} />
            </>
          )}
          <Tooltip
            contentStyle={{
              backgroundColor: colors.tooltipBg,
              borderColor: colors.tooltipBorder,
              color: colors.tooltipText,
              borderRadius: "6px",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="count" radius={[4, 4, 0, 0]}>
            {data.map((entry) => (
              <Cell
                key={entry.name}
                fill={colorBySeverity ? SEVERITY_COLORS[entry.name] || colors.primaryBar : colors.primaryBar}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendAreaChart({ data }) {
  const colors = useChartColors();
  if (!data || data.length === 0) {
    return <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">No trend data for selected month.</p>;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
          <XAxis dataKey="date" tick={{ fill: colors.axis, fontSize: 11 }} />
          <YAxis allowDecimals={false} tick={{ fill: colors.axis, fontSize: 11 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: colors.tooltipBg,
              borderColor: colors.tooltipBorder,
              color: colors.tooltipText,
              borderRadius: "6px",
              fontSize: "12px",
            }}
          />
          <Area
            type="monotone"
            dataKey="count"
            stroke={colors.primaryBar}
            fill={colors.primaryBar}
            fillOpacity={0.18}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
