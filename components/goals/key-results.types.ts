import type { ObjectiveRow } from "./objectives.types";
import type { PlanStatus } from "./plans.types";
import type { Config } from "./aggregation.types";

export type Measurement = "increase" | "decrease" | "milestone";
export type Aggregation = "own_key_results" | "children_only" | "blended";
export interface KRDefinition {
  title: string; type: Measurement; baseline: number; target: number; unit: string; evidenceRequired: boolean;
}
export interface KRFields {
  title: string; type: Measurement; baseline: string; target: string; unit: string; evidenceRequired: boolean;
}
export interface KeyResult extends KRDefinition {
  id: string; reportedActual: number | null; verifiedActual: number | null;
  reportedProgress: number | null; verifiedProgress: number | null;
  hasCheckIns: boolean | null; canEdit: boolean; unverified?: boolean;
}
export interface GoalDetail extends ObjectiveRow {
  ownerId: string | null; planStatus: PlanStatus | null; version: number | null;
  parent: { id: string; title: string } | null;
  alignment: "root" | "aligned" | "standalone" | "unavailable";
  standaloneReason: string | null; aggregationMode: Aggregation | null;
  aggregationConfiguration?: Config | null;
  keyResults: KeyResult[]; access: { addKR: boolean; viewAggregation?: boolean; configureAggregation?: boolean };
}
export interface KRWrite extends KRDefinition { expectedVersion: number }
export interface DetailAdapter {
  get(goalId: string, signal: AbortSignal): Promise<GoalDetail>;
  add(goalId: string, input: KRWrite): Promise<GoalDetail>;
  edit(goalId: string, krId: string, input: KRWrite): Promise<GoalDetail>;
}
export class DetailError extends Error {
  constructor(public readonly code: string, message: string, public readonly confirmedNoWrite = false) { super(message); }
}
