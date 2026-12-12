"use client";
import { useCallback, useMemo } from "react";
import CompletionRequests from "./completion-requests";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
export default function CompletionRequestsPreview({ initialGoalId = "", initialRequestId = "" }: { initialGoalId?: string; initialRequestId?: string }) {
  const session = useGoalsSession("personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.completionAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (!self) return <p role="alert">Your accountable Employee context is unavailable or access is denied.</p>;
  return <CompletionRequests adapter={adapter} identityKey={session} employeeId={self.id} initialGoalId={initialGoalId} initialRequestId={initialRequestId} refreshKey={revision} isCurrent={isCurrent} />;
}
