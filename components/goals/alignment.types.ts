import type { ObjectiveRow, Scope, GoalStatus } from "./objectives.types";
import type { Aggregation } from "./key-results.types";
import type { PlanStatus } from "./plans.types";

export type AlignmentState = "root" | "aligned" | "standalone" | "unavailable" | "invalid";
export interface AlignmentGoal extends ObjectiveRow {
  parentId: string | null; alignment: AlignmentState; aggregationMode: Aggregation | null;
}
export interface AlignmentPlan { id: string; title: string; status: PlanStatus }
export interface AlignmentData { planId: string | null; plans: AlignmentPlan[]; goals: AlignmentGoal[] }
export interface AlignmentAdapter { get(planId: string | null, signal: AbortSignal): Promise<AlignmentData> }
export interface AlignmentFilters { search: string; scope: Scope | "all"; status: GoalStatus | "all" }
export interface AlignmentNode { goal: AlignmentGoal; children: AlignmentNode[]; contextOnly: boolean }
export class AlignmentError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}
