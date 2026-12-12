"use client";

import GoalOverview from "./overview";
import { loadDemoOverview } from "./overview.fixture";
import { planDetailHref } from "./plans-utils";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import { useGoalsSession } from "./use-goals-session";

const destinations = { plan: planDetailHref, decisions: { approvals: "/employee/goals/approvals", verification: "/employee/goals/verification", completion: "/employee/goals/completion-requests" } };

// The only app adapter importing fictional records. There is no live request/fallback.
// Replace this adapter after the overview API contract and integration are approved.
export default function GoalOverviewPreview() {
  const session = useGoalsSession();
  const revision = usePrototypePlansRevision();
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <GoalOverview key={session} load={loadDemoOverview} destinations={destinations} refreshKey={revision} preview />;
}
