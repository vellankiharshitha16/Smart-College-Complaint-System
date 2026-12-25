import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";

const OPTIONS = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

export function ThemeSelector() {
  const { themeMode, setThemeMode } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className="inline-flex items-center rounded-md border border-enterprise-grey bg-enterprise-offwhite p-0.5 dark:border-enterprise-slate dark:bg-enterprise-graphite"
    >
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = themeMode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setThemeMode(id)}
            aria-pressed={active}
            title={`${label} theme`}
            className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors duration-150 ${
              active
                ? "bg-white text-enterprise-navy shadow-sm dark:bg-enterprise-navy dark:text-white"
                : "text-slate-600 hover:text-enterprise-navy dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
