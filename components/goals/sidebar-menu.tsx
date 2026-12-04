"use client";

import Link from "next/link";
import { useState } from "react";

const implemented = [
  { label: "Overview", href: "/hr/goals/overview" },
  { label: "Goal Plans", href: "/hr/goals/plans" },
  { label: "Objectives", href: "/hr/goals/objectives" },
  { label: "Goals workspace", href: "/hr/goals" },
];
const planned = ["Goal Alignment", "My Goals", "Approvals", "Check-ins", "Verification", "Completion Requests", "Progress History", "Progress Reports"];

// Render within HrShell: the existing HR route guard still controls access.
export default function GoalSidebarMenu({ currentPath, onNavigate }: { currentPath: string; onNavigate: () => void }) {
  const active = currentPath === "/hr/goals" || currentPath.startsWith("/hr/goals/");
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
        const selected = currentPath === item.href || (item.href === "/hr/goals/plans" && currentPath.startsWith(`${item.href}/`));
        return <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={selected ? "page" : undefined}
          className={`block rounded-lg px-3 py-2.5 text-sm font-medium transition focus-visible:outline-blue-600 ${selected ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}>{item.label}</Link>;
      })}
      <p className="px-3 pb-1 pt-3 text-xs font-medium text-slate-500">Coming later</p>
      {planned.map(name => <span key={name} aria-disabled="true" title="Available in a later stage" className="block rounded-lg px-3 py-2.5 text-sm text-slate-500">{name}</span>)}
    </div>
  </div>;
}
