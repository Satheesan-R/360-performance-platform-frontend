"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import GoalDetails from "./goal-details";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import { useGoalApprovals } from "./use-goal-approvals";
import GoalApprovalActions from "./goal-approval-actions";
import { useCheckIns } from "./use-check-ins";
import CheckInActions from "./check-in-actions";
import type { CheckInSelection } from "./check-ins.types";
import { useCompletion } from "./use-completion";
import CompletionActions from "./completion-actions";
import HistoryActions from "./history-actions";
import { useHistoryOptions } from "./use-progress-history";

export default function GoalDetailsPreview({ id, role = "hr", fromMyGoals = false, fromCheckIns = false }: { id: string; role?: "hr" | "employee"; fromMyGoals?: boolean; fromCheckIns?: boolean }) {
  const router = useRouter();
  const session = useGoalsSession(role === "employee" ? "personal" : "hr");
  const adapter = useMemo(() => prototypePlanStore.detailAdapterForContext(session, role === "employee"), [session, role]);
  const isCurrent = useCallback(() => session !== null && getGoalsSessionSnapshot() === session, [session]);
  const revision = usePrototypePlansRevision();
  const approvalAdapter = useMemo(() => prototypePlanStore.approvalAdapterForContext(session), [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  const approvals = useGoalApprovals(approvalAdapter, self?.id ?? "", revision, isCurrent);
  const checkInAdapter = useMemo(() => prototypePlanStore.checkInAdapterForContext(session), [session]);
  const checkIns = useCheckIns(checkInAdapter, self?.id ?? "", revision, isCurrent);
  const completionAdapter = useMemo(() => prototypePlanStore.completionAdapterForContext(session), [session]);
  const completions = useCompletion(completionAdapter, self?.id ?? "", revision, isCurrent);
  const historyAdapter = useMemo(() => prototypePlanStore.historyAdapterForContext(session), [session]);
  const history = useHistoryOptions(historyAdapter, isCurrent, revision);
  const openCheckIns = (selection: CheckInSelection) => { if (isCurrent()) router.push(`/employee/goals/check-ins?${new URLSearchParams(Object.entries(selection).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString()}`); };
  const list = role === "hr" ? "/hr/goals/objectives" : fromCheckIns ? "/employee/goals/check-ins" : fromMyGoals || !session?.startsWith("employee:") ? "/employee/goals" : "/employee/goals/objectives";
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <>{approvals.notice && <p role="status">{approvals.notice}{approvals.error ? " Refresh failed; reload approvals without repeating the write." : ""}</p>}{approvals.actionError && <p role="alert">{approvals.actionError}</p>}
    <GoalDetails goalId={id} identityKey={session} adapter={adapter} isCurrent={isCurrent} refreshKey={revision}
      onConfigureAggregation={goalId => { if (isCurrent()) router.push(`${role === "hr" ? "/hr" : "/employee"}/goals/objectives/${encodeURIComponent(goalId)}/aggregation${fromMyGoals ? "?from=my-goals" : fromCheckIns ? "?from=check-ins" : ""}`); }}
      checkInActions={(goalId, krId) => <CheckInActions goal={checkIns.data?.goals.find(g => g.id === goalId)} krId={krId} onOpen={openCheckIns} />}
      completionActions={goalId => <CompletionActions goal={completions.data?.goals.find(g => g.id === goalId)} onOpen={id => { if (isCurrent()) router.push(`/employee/goals/completion-requests?goalId=${encodeURIComponent(id)}`); }} />}
      historyActions={goalId => <HistoryActions goalId={goalId} allowed={history?.data?.goals.some(g => g.id === goalId) === true} onOpen={id => { if (isCurrent()) router.push(`/employee/goals/progress-history?goalId=${encodeURIComponent(id)}`); }} />}
      approvalActions={goal => <GoalApprovalActions version={goal.version} row={approvals.data?.myGoals.find(g => g.id === goal.id)} controller={approvals}
        onReview={submissionId => { if (isCurrent()) router.push(`/employee/goals/approvals${submissionId ? `?submissionId=${encodeURIComponent(submissionId)}` : ""}`); }} />}
      onBack={() => router.push(list)} onParent={role === "hr" ? parentId => router.push(`${list}/${encodeURIComponent(parentId)}`) : undefined} /></>;
}
