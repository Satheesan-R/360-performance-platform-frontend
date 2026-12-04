"use client";

import { useRouter, useSearchParams } from "next/navigation";
import CreateGoalPlanForm from "./create-plan-form";
import { prototypeCreatePlanAdapter, prototypePlanStore, prototypePlansAdapter } from "./prototype-plans";
import { defaultPlanQuery, planListHref, readPlanQuery } from "./plans-utils";
import type { PlanDetail, PlanQuery } from "./plans.types";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import { useGoalsSession } from "./use-goals-session";

export default function CreateGoalPlanPreview() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useGoalsSession();
  usePrototypePlansRevision();
  const query = readPlanQuery(params);

  async function openCreatedPlan(plan: PlanDetail) {
    // Refresh reads only. Locate the new draft even when old list filters excluded it.
    const next: PlanQuery = { ...defaultPlanQuery, status: "draft" };
    const controller = new AbortController();
    let data = await prototypePlansAdapter.list(next, controller.signal);
    while (!data.plans.some(item => item.id === plan.id) && next.page * next.limit < data.pagination.total) {
      next.page++;
      data = await prototypePlansAdapter.list(next, controller.signal);
    }
    if (!data.plans.some(item => item.id === plan.id)) throw new Error("Created plan is not visible in the refreshed list");
    router.push(planListHref(next));
  }

  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <CreateGoalPlanForm key={session} adapter={prototypeCreatePlanAdapter} canCreate={prototypePlanStore.getAccess().createPlan} prototype
    onCancel={() => router.push(planListHref(query))}
    onCheckPlans={() => router.push(planListHref(defaultPlanQuery))}
    onDone={openCreatedPlan} />;
}
