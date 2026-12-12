"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import GoalAlignment from "./goal-alignment";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";

export default function GoalAlignmentPreview() {
  const router = useRouter(), session = useGoalsSession();
  const revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.alignmentAdapterForContext(session), [session]);
  const view = useCallback((id: string) => {
    if (session && getGoalsSessionSnapshot() === session) router.push(`/hr/goals/objectives/${encodeURIComponent(id)}`);
  }, [session, router]);
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <GoalAlignment adapter={adapter} identityKey={session} refreshKey={revision} onView={view} />;
}
