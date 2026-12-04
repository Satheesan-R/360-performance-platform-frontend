"use client";

import Link from "next/link";
import { prototypePlanStore } from "./prototype-plans";
import { useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";

export default function EmployeeProposalEntry() {
  const session = useGoalsSession("employee");
  usePrototypePlansRevision();
  if (!session || !prototypePlanStore.getAccess().proposeGoal) return null;
  return <Link href="/employee/goals/propose" className="block rounded-xl border border-slate-200 p-4 transition hover:border-blue-300 hover:bg-blue-50">
    <p className="font-semibold text-slate-800">Propose an Objective</p>
    <p className="mt-1 text-sm text-slate-500">Prepare an individual Goal as a draft.</p>
  </Link>;
}
