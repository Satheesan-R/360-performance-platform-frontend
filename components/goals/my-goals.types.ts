import type { ObjectiveRow, GoalStatus } from "./objectives.types";
import type { Aggregation, GoalDetail, KeyResult } from "./key-results.types";
import type { PlanStatus } from "./plans.types";

export type PersonalKR = Omit<KeyResult, "canEdit" | "hasCheckIns">;
export interface PersonalGoal extends ObjectiveRow {
  ownerId: string; planStatus: PlanStatus | null; parent: GoalDetail["parent"];
  alignment: GoalDetail["alignment"]; aggregationMode: Aggregation | null; keyResults: PersonalKR[] | null;
}
export interface MyGoalsQuery { search: string; planId: string; status: GoalStatus | "all"; page: number; limit: number }
export interface MyGoalsData {
  self: { id: string; name: string }; goals: PersonalGoal[]; plans: { id: string; title: string }[];
  summary: { total: number; active: number; pendingApproval: number | null; completed: number };
  pagination: { page: number; limit: number; total: number }; access: { proposeGoal: boolean };
}
export interface MyGoalsAdapter { list(query: MyGoalsQuery, signal: AbortSignal): Promise<MyGoalsData> }
export class MyGoalsError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}
