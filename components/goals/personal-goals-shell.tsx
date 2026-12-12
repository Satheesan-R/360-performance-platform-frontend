"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import EmployeeShell from "@/components/layout/employee-shell";
import HrShell from "@/components/layout/hr-shell";
import { clearSession, getCurrentUser, getDashboardPath } from "@/lib/auth";
import { useGoalsSession } from "./use-goals-session";

export const isPersonalGoalPath = (path: string) => path === "/employee/goals" || path === "/employee/goals/propose" || path === "/employee/goals/approvals" || path === "/employee/goals/check-ins" || path === "/employee/goals/verification" || path === "/employee/goals/completion-requests" || path === "/employee/goals/progress-history" || path === "/employee/goals/progress-reports" || /^\/employee\/goals\/objectives\/[^/]+(?:\/aggregation)?$/.test(path);

// Only these existing Goal paths use the personal-role boundary. Every other
// employee page keeps its existing shell and exact Employee guard.
export default function PersonalGoalsShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return isPersonalGoalPath(path) ? <PersonalRoute>{children}</PersonalRoute> : <EmployeeShell>{children}</EmployeeShell>;
}
function PersonalRoute({ children }: { children: ReactNode }) {
  const session = useGoalsSession("personal"), router = useRouter();
  const path = usePathname();
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  const user = getCurrentUser();
  if (!user) return <p role="status">Checking your Goal workspace access…</p>;
  if (user.role === "hr") return <HrShell>{children}</HrShell>;
  if (user.role === "employee") return <EmployeeShell>{children}</EmployeeShell>;
  return <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
    <aside className="border-b border-slate-200 bg-white p-5 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
      <p className="text-lg font-bold text-blue-700">360 Performance</p><p className="mt-1 text-xs text-slate-500">Personal Goal workspace</p>
      <nav aria-label="Personal Goal navigation" className="mt-5 flex flex-wrap gap-3 lg:flex-col">
        <Link href={getDashboardPath(user.role)} className="rounded-lg px-3 py-2 text-sm text-slate-600 focus-visible:outline-blue-600">Dashboard</Link>
        <Link href="/employee/goals" aria-current={!["/employee/goals/approvals", "/employee/goals/check-ins", "/employee/goals/verification", "/employee/goals/completion-requests", "/employee/goals/progress-history", "/employee/goals/progress-reports"].includes(path) ? "page" : undefined} className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">My Goals</Link>
        <Link href="/employee/goals/approvals" aria-current={path === "/employee/goals/approvals" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Approvals</Link>
        <Link href="/employee/goals/check-ins" aria-current={path === "/employee/goals/check-ins" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Manual Check-ins</Link>
        <Link href="/employee/goals/verification" aria-current={path === "/employee/goals/verification" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Verification</Link>
        <Link href="/employee/goals/completion-requests" aria-current={path === "/employee/goals/completion-requests" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Completion Requests</Link>
        <Link href="/employee/goals/progress-history" aria-current={path === "/employee/goals/progress-history" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Progress History</Link>
        <Link href="/employee/goals/progress-reports" aria-current={path === "/employee/goals/progress-reports" ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600">Progress Reports</Link>
      </nav>
      <button type="button" className="mt-5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-700" onClick={() => { clearSession(); router.replace("/login"); }}>Log out</button>
    </aside><div className="min-w-0 flex-1 p-5 sm:p-8">{children}</div>
  </div>;
}
