"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import MyGoals from "./my-goals";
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

export default function MyGoalsPreview() {
  const router = useRouter(), session = useGoalsSession("personal");
  const revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.myGoalsAdapterForContext(session), [session]);
  const approvalAdapter = useMemo(() => prototypePlanStore.approvalAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  const approvals = useGoalApprovals(approvalAdapter, self?.id ?? "", revision, isCurrent);
  const checkInAdapter = useMemo(() => prototypePlanStore.checkInAdapterForContext(session), [session]);
  const checkIns = useCheckIns(checkInAdapter, self?.id ?? "", revision, isCurrent);
  const completionAdapter = useMemo(() => prototypePlanStore.completionAdapterForContext(session), [session]);
  const completions = useCompletion(completionAdapter, self?.id ?? "", revision, isCurrent);
  const historyAdapter = useMemo(() => prototypePlanStore.historyAdapterForContext(session), [session]);
  const history = useHistoryOptions(historyAdapter, isCurrent, revision);
  const openCheckIns = (selection: CheckInSelection = {}) => { if (isCurrent()) router.push(`/employee/goals/check-ins?${new URLSearchParams(Object.entries(selection).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString()}`); };
  const openApprovals = (id?: string) => { if (isCurrent()) router.push(`/employee/goals/approvals${id ? `?submissionId=${encodeURIComponent(id)}` : ""}`); };
  const view = useCallback((id: string) => {
    if (session && getGoalsSessionSnapshot() === session) router.push(`/employee/goals/objectives/${encodeURIComponent(id)}?from=my-goals`);
  }, [session, router]);
  const propose = useCallback(() => {
    if (session && getGoalsSessionSnapshot() === session) router.push("/employee/goals/propose?from=my-goals");
  }, [session, router]);
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (!self) return <p role="alert">Your accountable Employee context is unavailable or access is denied.</p>;
  return <>{approvals.notice && <p role="status">{approvals.notice}{approvals.error ? " Refresh failed; reload approvals without repeating the write." : ""}</p>}{approvals.actionError && <p role="alert">{approvals.actionError}</p>}
    <MyGoals key={session} adapter={adapter} employeeId={self.id} identityKey={session} refreshKey={revision}
      onView={view} onPropose={propose} proposalReady detailsReady onApprovals={() => openApprovals()}
      onCheckIns={() => openCheckIns()} checkInActions={(id, krId) => <CheckInActions goal={checkIns.data?.goals.find(g => g.id === id)} krId={krId} onOpen={openCheckIns} />}
      completionActions={id => <CompletionActions goal={completions.data?.goals.find(g => g.id === id)} onOpen={goalId => { if (isCurrent()) router.push(`/employee/goals/completion-requests?goalId=${encodeURIComponent(goalId)}`); }} />}
      historyActions={id => <HistoryActions goalId={id} allowed={history?.data?.goals.some(g => g.id === id) === true} onOpen={goalId => { if (isCurrent()) router.push(`/employee/goals/progress-history?goalId=${encodeURIComponent(goalId)}`); }} />}
      approvalActions={id => <GoalApprovalActions row={approvals.data?.myGoals.find(g => g.id === id)} controller={approvals} onReview={openApprovals} />} /></>;
}
