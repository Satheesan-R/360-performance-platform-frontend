import type { OverviewLoad } from "./overview.types";
import { getPrototypeObjectives, getPrototypePlans } from "./prototype-plans";

// Explicit projection of shared prototype records, never a real-request error fallback.
export const loadDemoOverview: OverviewLoad = async (planId, signal) => {
  signal.throwIfAborted();
  const plans = getPrototypePlans();
  if (planId !== null && !plans.some(plan => plan.id === planId)) throw new Error("Unknown preview plan");
  const goals = getPrototypeObjectives().filter(goal => planId === null || goal.planId === planId);
  const banking = planId === null || planId === "demo-plan";
  return {
    selectedPlanId: planId,
    plans: plans.map(({ id, title, startDate, endDate, status, canViewDetails }) => ({ id, title, startDate, endDate, status, canViewDetails })),
    goals: goals.map(goal => ({
      id: goal.id, planId: goal.planId, title: goal.title, ownerName: goal.ownerName ?? "Unavailable",
      scope: goal.scope, status: goal.status, approval: goal.approval,
      reportedProgress: goal.reportedProgress, verifiedProgress: goal.verifiedProgress, canViewDetails: false,
    })),
    summary: {
      visibleObjectives: goals.length,
      myActiveGoals: planId === "demo-plan" ? 1 : goals.length === 0 ? 0 : null,
      // Supplied UI 01 prototype summary; no new authoritative progress calculation.
      averageVerifiedProgress: banking ? 292 / 6 : null,
      verifiedSampleSize: banking ? 6 : 0,
      pendingDecisions: { approvals: planId === "demo-plan" ? 0 : null, verification: planId === "demo-plan" ? 0 : null, completion: null },
    },
    access: { createPlan: false, createGoal: false, proposeGoal: false, decisionPages: { approvals: false, verification: false, completion: false } },
  };
};
