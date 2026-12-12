"use client";
import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import ProgressReports from "./progress-reports";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
export default function ProgressReportsPreview() {
  const router = useRouter(), session = useGoalsSession("personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.reportAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <ProgressReports adapter={adapter} identityKey={session} refreshKey={revision} isCurrent={isCurrent}
    onDetails={id => { if (isCurrent()) router.push(`${session.startsWith("hr:") ? "/hr" : "/employee"}/goals/objectives/${encodeURIComponent(id)}`); }}
    onHistory={id => { if (isCurrent()) router.push(`/employee/goals/progress-history?goalId=${encodeURIComponent(id)}`); }} />;
}
