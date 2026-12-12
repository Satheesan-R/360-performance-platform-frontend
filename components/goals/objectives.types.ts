import type { Approval, GoalStatus, Scope } from "./overview.types";
export type { Approval, GoalStatus, Scope } from "./overview.types";

export interface ObjectiveRow {
  id: string; title: string; description: string; planId: string; planTitle: string | null;
  scope: Scope; ownerName: string | null; status: GoalStatus; approval: Approval | null;
  reportedProgress: number | null; verifiedProgress: number | null; canViewDetails: boolean; unverified?: boolean;
}
export interface ObjectiveQuery {
  search: string; planId: string; scope: Scope | "all"; status: GoalStatus | "all";
  approval: Approval | "all" | "unavailable"; page: number; limit: number;
}
export interface ObjectiveList {
  objectives: ObjectiveRow[]; plans: { id: string; title: string }[];
  summary: { total: number; active: number; draft: number; completed: number; cancelled: number };
  pagination: { page: number; limit: number; total: number };
  access: { createGoal: boolean; proposeGoal: boolean };
}
export interface ObjectivesAdapter { list(query: ObjectiveQuery, signal: AbortSignal): Promise<ObjectiveList> }
