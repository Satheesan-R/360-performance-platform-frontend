"use client";

import { useRouter, useSearchParams } from "next/navigation";
import GoalPlans from "./plans";
import GoalPlanDetail from "./plan-detail";
import { prototypePlansAdapter } from "./prototype-plans";
import { planDetailHref, planListHref, readPlanQuery } from "./plans-utils";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import { useGoalsSession } from "./use-goals-session";

// Explicit preview adapter boundary. Never substitute this after a real API error.
export default function GoalPlansPreview({ id }: { id?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const query = readPlanQuery(params);
  const session = useGoalsSession();
  const revision = usePrototypePlansRevision();
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (id !== undefined) {
    return <GoalPlanDetail key={session} id={id} adapter={prototypePlansAdapter} prototype onBack={() => router.push(planListHref(query))} />;
  }
  return <GoalPlans key={session} adapter={prototypePlansAdapter} query={query} refreshKey={revision} prototype
    onCreate={() => router.push(`/hr/goals/plans/create${planListHref(query).slice("/hr/goals/plans".length)}`)}
    onQueryChange={next => window.history.replaceState(null, "", planListHref(next))}
    onView={planId => router.push(planDetailHref(planId, query))} />;
}
