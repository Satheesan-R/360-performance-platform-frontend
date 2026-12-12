"use client";
import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import ProgressHistory from "./progress-history";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
export default function ProgressHistoryPreview({ initialGoalId = "" }: { initialGoalId?: string }) {
  const router = useRouter(), session = useGoalsSession("personal");
  const adapter = useMemo(() => prototypePlanStore.historyAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <ProgressHistory adapter={adapter} identityKey={session} initialGoalId={initialGoalId} isCurrent={isCurrent} onSource={source => {
    if (isCurrent()) router.push(source.kind === "approval" ? `/employee/goals/approvals?submissionId=${encodeURIComponent(source.id)}` : `/employee/goals/completion-requests?requestId=${encodeURIComponent(source.id)}`);
  }} />;
}
