"use client";
export default function HistoryActions({ goalId, allowed, onOpen }: { goalId: string; allowed: boolean; onOpen: (id: string) => void }) {
  if (!allowed) return null;
  return <div className="mt-3"><button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-700 focus-visible:outline-blue-600" onClick={() => onOpen(goalId)}>View Progress History</button></div>;
}
