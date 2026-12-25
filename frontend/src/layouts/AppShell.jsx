import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FilePlus2,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sliders,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { ThemeSelector } from "../components/common/ThemeSelector";
import { Button } from "../components/common/Button";
import { useAuth } from "../hooks/useAuth";
import { USER_ROLES } from "../utils/constants";

function getNavSections(role) {
  if (role === USER_ROLES.STUDENT) {
    return [
      {
        label: "Workspace",
        items: [
          { to: "/student", label: "Overview", icon: LayoutDashboard, end: true },
          { to: "/student/submit", label: "Submit Complaint", icon: FilePlus2 },
          { to: "/student/complaints", label: "My Complaints", icon: ClipboardList },
        ],
      },
    ];
  }

  if (role === USER_ROLES.STAFF) {
    return [
      {
        label: "Department Triage",
        items: [
          { to: "/staff", label: "Department Queue", icon: ClipboardList, end: true },
        ],
      },
    ];
  }

  return [
    {
      label: "Operations",
      items: [
        { to: "/admin", label: "Analytics Overview", icon: BarChart3, end: true },
        { to: "/admin/complaints", label: "All Complaints", icon: ClipboardList },
        { to: "/admin/reports", label: "Management Reports", icon: FileText },
      ],
    },
    {
      label: "Administration",
      items: [
        { to: "/admin/staff-requests", label: "Staff Requests", icon: UserCheck },
        { to: "/admin/departments", label: "Departments", icon: Building2 },
        { to: "/admin/users", label: "Users & Roles", icon: Users },
      ],
    },
    {
      label: "Governance & NLP",
      items: [
        { to: "/admin/rules", label: "Rules & Escalation", icon: Sliders },
        { to: "/admin/audit-logs", label: "Audit Logs", icon: History },
        { to: "/admin/nlp-evaluation", label: "NLP Evaluation", icon: Sparkles },
      ],
    },
  ];
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const sections = getNavSections(user?.role);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const renderNavContent = (isMobile = false) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-enterprise-grey px-4 dark:border-enterprise-slate">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-enterprise-navy text-white dark:bg-enterprise-blue">
            <ShieldCheck className="h-4 w-4" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="truncate">
              <p className="truncate text-sm font-semibold text-enterprise-navy dark:text-white">
                SCMS Portal
              </p>
              <p className="truncate text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {user?.role} workspace
              </p>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {sections.map((section) => (
          <div key={section.label}>
            {(!collapsed || isMobile) && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {section.label}
              </p>
            )}
            <ul className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors duration-150 ${
                          isActive
                            ? "bg-enterprise-navy text-white dark:bg-enterprise-blue dark:text-white"
                            : "text-enterprise-slate hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                        } ${collapsed && !isMobile ? "justify-center" : ""}`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-enterprise-grey p-3 dark:border-enterprise-slate">
        {(!collapsed || isMobile) && (
          <div className="mb-2.5 rounded-md bg-enterprise-offwhite px-3 py-2 dark:bg-enterprise-graphite">
            <p className="truncate text-xs font-semibold text-enterprise-navy dark:text-white">
              {user?.full_name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
        )}
        <Button
          variant="secondary"
          size="sm"
          onClick={handleLogout}
          className="w-full"
          title="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" />
          {(!collapsed || isMobile) && <span>Sign Out</span>}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-enterprise-offwhite dark:bg-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-enterprise-grey bg-white transition-all duration-200 dark:border-enterprise-slate dark:bg-enterprise-navy lg:block ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 border-r border-enterprise-grey bg-white dark:border-enterprise-slate dark:bg-enterprise-navy">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-enterprise-grey bg-white px-4 sm:px-6 dark:border-enterprise-slate dark:bg-enterprise-navy">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="inline-flex items-center rounded border border-enterprise-grey bg-enterprise-offwhite px-2 py-0.5 text-xs font-medium capitalize text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-200">
              {user?.role} Portal
            </span>
          </div>

          <div className="flex items-center gap-3">
            <ThemeSelector />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl animate-fade-in-up">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
