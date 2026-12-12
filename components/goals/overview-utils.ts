import type { DecisionKind, OverviewData } from "./overview.types";

export const decisions: DecisionKind[] = ["approvals", "verification", "completion"];
export const decisionLabels: Record<DecisionKind, string> = {
  approvals: "Goal approvals",
  verification: "Achievement verification",
  completion: "Completion requests",
};

export function formatProgress(value: number | null): string {
  return value === null || !Number.isFinite(value) || value < 0 || value > 100
    ? "Unavailable"
    : `${Number(value.toFixed(1))}%`;
}

// Only a trusted complete-history projection may mark a baseline as unverified.
// Unknown history and unavailable values retain their existing representation.
export function verifiedLabel(value: number | null, unverified: boolean | undefined, fallback: string): string {
  return value === 0 && unverified === true ? "0% · Unverified" : fallback;
}

export function formatCount(value: number | null): string {
  return value === null || !Number.isSafeInteger(value) || value < 0
    ? "Unavailable"
    : String(value);
}

export function pendingTotal(pending: OverviewData["summary"]["pendingDecisions"]): number | null {
  if (decisions.some(kind => formatCount(pending[kind]) === "Unavailable")) return null;
  const total = decisions.reduce((sum, kind) => sum + pending[kind]!, 0);
  return Number.isSafeInteger(total) ? total : null;
}

export function label(value: string | null): string {
  return value === null ? "Unavailable" : value.replace(/_/g, " ").replace(/^./, char => char.toUpperCase());
}

export function validatePlanContext(data: OverviewData, planId: string | null): void {
  if (data.selectedPlanId !== planId || (planId !== null && (
    !data.plans.some(plan => plan.id === planId) || data.goals.some(goal => goal.planId !== planId)
  ))) {
    throw new Error("Unexpected plan context");
  }
}
