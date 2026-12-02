"use client";

import Link from "next/link";
import ProfileMenu from "./profile-menu";
import HrProfileMenu from "./hr-profile-menu";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import ProtectedRoute from "@/components/auth/protected-route";
import type { UserRole } from "@/types/auth";
import EmployeeReviewNotifications from "./employee-review-notifications";
import TemplateApprovalNotificationBell, { TemplateApprovalNotificationsProvider } from "./template-approval-notifications";

export type WorkspaceNavigationItem = {
  label: string;
  href: string;
  short: string;
  comingSoon?: boolean;
};

export default function WorkspaceShell({
  children,
  role,
  title,
  description,
  initials,
  navigation,
  brand,
}: {
  children: ReactNode;
  role: UserRole;
  title: string;
  description?: string;
  initials: string;
  navigation: readonly WorkspaceNavigationItem[];
  brand?: string;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const isHr = role === "hr";
  const approvalRole = role === "hr" || role === "admin" ? role : undefined;
  const contentClass = isHr
    ? "px-4 py-5 sm:px-5 sm:py-8 lg:px-12"
    : role === "employee"
      ? "px-4 py-5 sm:px-5 sm:py-8 lg:px-6"
      : "p-5 sm:p-8";

  const workspace = (
      <div className={`min-h-screen bg-slate-50 text-slate-900 lg:flex ${isHr ? "hr-workspace" : ""}`}>
        {menuOpen && (
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
            onClick={() => setMenuOpen(false)}
          />
        )}

        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white text-slate-700 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible"}`}
        >
          <div className={`flex shrink-0 items-center justify-between border-b border-slate-200 px-6 ${isHr ? "h-16" : "h-20"}`}>
            <div>
              <p className="text-lg font-bold text-blue-700">{brand ?? (isHr ? "Perform 360" : "360 Performance")}</p>
              <p className="text-xs text-slate-500">{title}</p>
            </div>
            <button
              type="button"
              className="text-2xl text-slate-500 lg:hidden"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              ×
            </button>
          </div>

          <nav aria-label={title} id="workspace-navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-6">
            {navigation.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={pathname === item.href ? "page" : active ? "location" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${active ? "bg-blue-100" : "bg-slate-100"}`}
                  >
                    {item.short}
                  </span>
                  <span className="min-w-0 flex-1">{item.label}</span>
                  {item.comingSoon && <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">Coming soon</span>}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <header className={`sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-5 backdrop-blur sm:px-8 ${isHr ? "h-16 lg:justify-end" : "h-20"}`}>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-lg lg:hidden"
                aria-label="Open menu" aria-expanded={menuOpen} aria-controls="workspace-navigation"
              >
                ☰
              </button>
              {!isHr && <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                  {title}
                </p>
                <p className="text-sm text-slate-500">
                  {description}
                </p>
              </div>}
            </div>
            <div className="flex items-center gap-2">
              {role === "employee" && <EmployeeReviewNotifications />}
              {approvalRole && <TemplateApprovalNotificationBell role={approvalRole} />}
              {isHr ? (
                <>
                  <span aria-hidden="true" className="h-6 w-px shrink-0 bg-slate-200" />
                  <HrProfileMenu />
                </>
              ) : <ProfileMenu initials={initials} />}
            </div>
          </header>
          <div className={contentClass}>{children}</div>
        </div>
      </div>
  );
  return (
    <ProtectedRoute role={role}>
      {approvalRole ? <TemplateApprovalNotificationsProvider role={approvalRole}>{workspace}</TemplateApprovalNotificationsProvider> : workspace}
    </ProtectedRoute>
  );
}
