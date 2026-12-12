import type { OverviewLoad } from "./overview.types";
import { getPrototypeObjectives, getPrototypePlans, prototypePlanStore } from "./prototype-plans";

// Explicit projection of shared prototype records, never a real-request error fallback.
export const loadDemoOverview: OverviewLoad = async (planId, signal) => {
  signal.throwIfAborted();
  const plans = getPrototypePlans();
  if (planId !== null && !plans.some(plan => plan.id === planId)) throw new Error("Unknown preview plan");
  const goals = getPrototypeObjectives().filter(goal => planId === null || goal.planId === planId);
  const approvals = prototypePlanStore.getApprovalSummary(planId);
  const verification = prototypePlanStore.getVerificationSummary(planId);
  const completion = prototypePlanStore.getCompletionSummary(planId);
  const verified = goals.filter(g => typeof g.verifiedProgress === "number" && Number.isFinite(g.verifiedProgress) && g.verifiedProgress >= 0 && g.verifiedProgress <= 100 && !g.unverified);
  return {
    selectedPlanId: planId,
    plans: plans.map(({ id, title, startDate, endDate, status, canViewDetails }) => ({ id, title, startDate, endDate, status, canViewDetails })),
    goals: goals.map(goal => ({
      id: goal.id, planId: goal.planId, title: goal.title, ownerName: goal.ownerName ?? "Unavailable",
      scope: goal.scope, status: goal.status, approval: goal.approval,
      reportedProgress: goal.reportedProgress, verifiedProgress: goal.verifiedProgress, unverified: goal.unverified, canViewDetails: false,
    })),
    summary: {
      visibleObjectives: goals.length,
      myActiveGoals: planId === "demo-plan" ? 1 : goals.length === 0 ? 0 : null,
      // Summary of authorized stored projections; no KR or child calculation here.
      averageVerifiedProgress: verified.length ? verified.reduce((n, g) => n + g.verifiedProgress!, 0) / verified.length : null,
      verifiedSampleSize: verified.length,
      pendingDecisions: { approvals: approvals.count, verification: verification.count, completion: completion.count },
    },
    access: { createPlan: false, createGoal: false, proposeGoal: false, decisionPages: { approvals: approvals.allowed, verification: verification.allowed, completion: completion.allowed } },
  };
};
