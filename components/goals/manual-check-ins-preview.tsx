"use client";
import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import ManualCheckIns from "./manual-check-ins";
import type { CheckInSelection } from "./check-ins.types";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
export default function ManualCheckInsPreview({ selection }: { selection: CheckInSelection }) {
  const router = useRouter(), session = useGoalsSession("personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.checkInAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (!self) return <p role="alert">Your accountable Employee context is unavailable or access is denied.</p>;
  return <ManualCheckIns adapter={adapter} identityKey={session} employeeId={self.id} selection={selection} refreshKey={revision} isCurrent={isCurrent}
    onViewGoal={id => { if (isCurrent()) router.push(`/employee/goals/objectives/${encodeURIComponent(id)}?from=check-ins`); }} onMyGoals={() => { if (isCurrent()) router.push("/employee/goals"); }} />;
}
