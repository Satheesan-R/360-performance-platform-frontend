"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import GoalApprovals from "./goal-approvals";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";

export default function GoalApprovalsPreview({ submissionId }: { submissionId?: string }) {
  const router = useRouter(), session = useGoalsSession("personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.approvalAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (!self) return <p role="alert">Your accountable Employee context is unavailable or access is denied.</p>;
  return <GoalApprovals key={session} adapter={adapter} identityKey={session} employeeId={self.id} refreshKey={revision} isCurrent={isCurrent} initialSubmissionId={submissionId}
    onMyGoals={() => { if (isCurrent()) router.push("/employee/goals"); }}
    onViewGoal={id => { if (isCurrent()) router.push(`/employee/goals/objectives/${encodeURIComponent(id)}?from=my-goals`); }} />;
}
