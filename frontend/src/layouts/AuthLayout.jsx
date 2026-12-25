import { ShieldCheck } from "lucide-react";
import { Outlet } from "react-router-dom";
import { ThemeSelector } from "../components/common/ThemeSelector";

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-enterprise-offwhite dark:bg-[#0F172A]">
      <header className="flex items-center justify-between border-b border-enterprise-grey bg-white px-6 py-3.5 dark:border-enterprise-slate dark:bg-enterprise-navy">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-enterprise-navy text-white dark:bg-enterprise-blue">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-enterprise-navy dark:text-white">
              Campus Complaint Triage & Routing
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Enterprise Severity Detection Portal
            </p>
          </div>
        </div>
        <ThemeSelector />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md animate-fade-in-up">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
