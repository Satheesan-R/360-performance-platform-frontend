"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ResourceState, secondaryClass } from "@/components/organization/ui";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { reviewerRoleLabels } from "@/lib/reviewer-assignments";
import { getAssignedReview, getAssignedReviewCycles, getAssignedReviewResponse } from "@/services/review-cycle.service";
import type { AssignedReviewList } from "@/types/review-cycle";

type Cycle = AssignedReviewList["cycles"][number];
const panelClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

async function loadAssignments(cycleId: string, signal: AbortSignal) {
  const { assignments } = await getAssignedReview(cycleId, signal);
  const rows = [];
  for (let start = 0; start < assignments.length; start += 8) {
    signal.throwIfAborted();
    const batch = await Promise.all(assignments.slice(start, start + 8).map(async (assignment) => {
      const { submittedAt } = await getAssignedReviewResponse(cycleId, assignment.employeeId, signal);
      return { ...assignment, submittedAt };
    }));
    rows.push(...batch);
  }
  return rows;
}

function CycleOverview({ cycle, dashboard }: { cycle: Cycle; dashboard: boolean }) {
  const load = useCallback((signal: AbortSignal) => loadAssignments(cycle._id, signal), [cycle._id]);
  const { data, loading, error, reload } = useOrganizationResource(load);
  const [filter, setFilter] = useState("all");
  if (loading) return <p role="status" className={panelClass}>Loading review progress…</p>;
  if (error || !data) return <ResourceState loading={false} error={error} retry={reload} />;

  const today = new Date().toISOString().slice(0, 10);
  const ended = cycle.endDate.slice(0, 10) < today;
  const cycleStatus = ended ? "Ended" : cycle.startDate.slice(0, 10) > today ? "Upcoming" : "Active";
  const completed = data.filter((row) => row.submittedAt);
  const pending = data.length - completed.length;
  const completion = data.length ? Math.round(completed.length / data.length * 100) : 0;
  const recent = [...completed].sort((first, second) => (second.submittedAt ?? "").localeCompare(first.submittedAt ?? "")).slice(0, 5);
  const visible = data.filter((row) => filter === "all" || (filter === "completed" ? Boolean(row.submittedAt) : !row.submittedAt));
  const metrics = [
    ["Selected cycle status", cycleStatus],
    ["Pending reviews", pending],
    ["Completed reviews", completed.length],
    ["Overdue reviews", ended ? pending : 0],
  ];

  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value]) => (
          <div key={label} className={panelClass}>
            <dt className="text-sm font-medium text-slate-600">{label}</dt>
            <dd className="mt-2 text-2xl font-bold text-slate-950">{value}</dd>
          </div>
        ))}
      </dl>
      <section className={panelClass} aria-label="Review completion">
        <h2 className="text-lg font-semibold">Review completion</h2>
        <p className="mt-1 text-sm text-slate-600">{completed.length} of {data.length} assigned reviews submitted</p>
        <div className="mt-3 flex items-center gap-3">
          <progress aria-label="Assigned review completion" value={completion} max={100} className="h-3 min-w-0 flex-1 accent-blue-600" />
          <span className="text-sm font-semibold">{completion}%</span>
        </div>
      </section>
      <section className={panelClass} aria-label={dashboard ? "Recent activities" : "Review assignments"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{dashboard ? "Recent activities" : "Review assignments"}</h2>
          <Link className="text-sm font-semibold text-blue-700 hover:underline" href={`/manager/reviews?cycleId=${encodeURIComponent(cycle._id)}`}>Open performance reviews</Link>
        </div>
        {!dashboard && (
          <label className="mt-3 flex items-center gap-2 text-sm font-medium">
            Status
            <select className="rounded-lg border border-slate-300 bg-white px-2 py-1" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All</option>
              <option value="pending">Pending and overdue</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        )}
        <ul className="mt-2 divide-y divide-slate-100">
          {(dashboard ? recent : visible).map((row) => (
            <li key={row.employeeId} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
              <span>{row.participantName || "Participant"} <span className="text-slate-600">· {reviewerRoleLabels[row.role]}</span></span>
              <span className="font-medium">{row.submittedAt ? `Submitted ${row.submittedAt.slice(0, 10)}` : ended ? "Overdue" : "Pending"}</span>
            </li>
          ))}
        </ul>
        {!(dashboard ? recent : visible).length && <p className="mt-3 text-sm text-slate-600">{dashboard ? "No submissions recorded for this cycle." : "No assignments match this filter."}</p>}
      </section>
    </>
  );
}

export default function ManagerReviewOverview({ dashboard = false }: { dashboard?: boolean }) {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState("");
  const load = useCallback(async (signal: AbortSignal) => ({
    page,
    result: await getAssignedReviewCycles(page, signal),
  }), [page]);
  const { data, loading, error, reload } = useOrganizationResource(load);
  const result = data?.page === page ? data.result : null;
  const waiting = loading || (!result && !error);
  const cycles = result?.cycles ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const selected = cycles.find((cycle) => cycle._id === selectedId)
    ?? cycles.find((cycle) => cycle.startDate.slice(0, 10) <= today && cycle.endDate.slice(0, 10) >= today)
    ?? cycles[0];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">{dashboard ? "Assigned review overview" : "Assigned review progress"}</h2>
        <p className="mt-1 text-sm text-slate-600">Shows reviews assigned to you. Department-wide reviewer activity is unavailable.</p>
      </div>
      <ResourceState loading={false} error={error} retry={reload} />
      {waiting && <p role="status" className={panelClass}>Loading assigned cycles…</p>}
      {!waiting && !error && (
        <>
          {selected ? (
            <div className={`${panelClass} flex flex-wrap items-end justify-between gap-3`}>
              <label className="flex min-w-0 flex-col gap-2 text-sm font-semibold">
                Assigned cycle
                <select className="rounded-lg border border-slate-300 bg-white px-3 py-2" value={selected._id} onChange={(event) => setSelectedId(event.target.value)}>
                  {cycles.map((cycle) => <option key={cycle._id} value={cycle._id}>{cycle.name}</option>)}
                </select>
              </label>
              <p className="text-sm text-slate-600">{selected.startDate.slice(0, 10)} to {selected.endDate.slice(0, 10)} (UTC)</p>
            </div>
          ) : <p className={panelClass}>No published review cycles are assigned to you.</p>}
          {result && (page > 1 || result.pagination.totalPages > 1) && (
            <div className="flex items-center gap-3">
              <button type="button" className={secondaryClass} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous cycles</button>
              <button type="button" className={secondaryClass} disabled={page >= result.pagination.totalPages} onClick={() => setPage(page + 1)}>Next cycles</button>
            </div>
          )}
          {selected && <CycleOverview key={selected._id} cycle={selected} dashboard={dashboard} />}
        </>
      )}
    </div>
  );
}
