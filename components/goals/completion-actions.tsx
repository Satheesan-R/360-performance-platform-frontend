"use client";
import type { GoalRow } from "./completion.types";
export default function CompletionActions({ goal, onOpen }: { goal?: GoalRow; onOpen: (id: string) => void }) {
  if (!goal) return null;
  return <div className="mt-3"><button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600" onClick={() => onOpen(goal.id)}>{goal.status === "completed" ? "View completion history" : goal.currentRequestId ? "View completion request" : "Review completion readiness"}</button></div>;
}
