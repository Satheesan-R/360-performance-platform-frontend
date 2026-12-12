"use client";

import Link from "next/link";
import { useState } from "react";

const implemented = [
  { label: "Overview", href: "/hr/goals/overview" },
  { label: "Goal Plans", href: "/hr/goals/plans" },
  { label: "Objectives", href: "/hr/goals/objectives" },
  { label: "Goal Alignment", href: "/hr/goals/alignment" },
  { label: "My Goals", href: "/employee/goals" },
  { label: "Approvals", href: "/employee/goals/approvals" },
  { label: "Manual Check-ins", href: "/employee/goals/check-ins" },
  { label: "Verification", href: "/employee/goals/verification" },
  { label: "Completion Requests", href: "/employee/goals/completion-requests" },
  { label: "Progress History", href: "/employee/goals/progress-history" },
  { label: "Progress Reports", href: "/employee/goals/progress-reports" },
  { label: "Goals workspace", href: "/hr/goals" },
];

// Render within HrShell: the existing HR route guard still controls access.
export default function GoalSidebarMenu({ currentPath, onNavigate }: { currentPath: string; onNavigate: () => void }) {
  const personal = currentPath === "/employee/goals" || currentPath === "/employee/goals/propose" || /^\/employee\/goals\/objectives\/[^/]+(?:\/aggregation)?$/.test(currentPath);
  const active = personal || ["/employee/goals/approvals", "/employee/goals/check-ins", "/employee/goals/verification", "/employee/goals/completion-requests", "/employee/goals/progress-history", "/employee/goals/progress-reports"].includes(currentPath) || currentPath === "/hr/goals" || currentPath.startsWith("/hr/goals/");
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const open = expanded ?? active;

  return <div>
    <button type="button" aria-expanded={open} aria-controls="goals-submenu" onClick={() => setExpanded(!open)}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition focus-visible:outline-blue-600 ${active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}>
      <span aria-hidden="true" className={`flex h-8 w-8 items-center justify-center rounded-lg text-[10px] font-bold ${active ? "bg-blue-100" : "bg-slate-100"}`}>GO</span>
      <span className="flex-1">Goal &amp; OKR</span>
      <span aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`}>⌄</span>
    </button>
    <div id="goals-submenu" hidden={!open} className="ml-7 mt-2 space-y-1 border-l border-slate-200 pl-3">
      {implemented.map(item => {
        const selected = currentPath === item.href || (item.href === "/employee/goals" && personal) || (["/hr/goals/plans", "/hr/goals/objectives"].includes(item.href) && currentPath.startsWith(`${item.href}/`));
        return <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={selected ? "page" : undefined}
          className={`block rounded-lg px-3 py-2.5 text-sm font-medium transition focus-visible:outline-blue-600 ${selected ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}>{item.label}</Link>;
      })}
    </div>
  </div>;
}
